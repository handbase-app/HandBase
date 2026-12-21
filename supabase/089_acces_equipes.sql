-- Nextar : ACCÈS LIMITÉ À CERTAINES ÉQUIPES (maquette 74 « Accès à une seule équipe (N1) », validée « Oui à tout »).
-- À exécuter APRÈS 088_compte_nextar_preuve.sql : base de TEST d'abord (requête de contrôle en fin de fichier, essai complet :
-- tools/essai-sql-089/lancer.sh), puis la vraie base hand. Rejouable (create or replace, drop … if exists, create index if not
-- exists). AUCUNE donnée existante n'est modifiée : tant qu'aucune affectation ne porte d'équipes, chacun voit exactement ce
-- qu'il voyait (vérifié ligne pour ligne par l'essai, avant et après le script).
--
-- LE BESOIN : l'entraîneur de la N1 entre avec son compte Nextar et ne voit que la N1. Jusqu'ici le périmètre se réglait par
-- unité de la structure (046/047) : la N1, les U18 et les U15 sont du même club, il aurait tout vu.
--
-- 1) RÉGLAGE : sur une AFFECTATION (hb_assignments, champ libre data.equipes, écrit par un administrateur comme le reste de la
--    structure : hb_upsert, ou hb_accepter_demande) : la liste des équipes vues, par leur nom sans saison (« N1 Club »).
--      - pas de champ (ou null) : l'affectation donne son unité, comme avant (« Tout le club ») ;
--      - un tableau : l'affectation ne donne QUE ces équipes (tableau vide ou mal formé : rien). Son unité ne compte plus
--        (ni joueurs du club, ni canaux du direct, ni niveau Fédération).
--    Compte « limité » = au moins une affectation avec équipes, aucune sans, et pas administrateur. Un compte qui a aussi une
--    affectation sans équipes garde tout ce qu'elle donne, plus ses équipes. Les administrateurs voient tout.
-- 2) ÉQUIPE = GROUPE, CLÉ STABLE = SON NOM SANS LA SAISON (hb_equipe_cle) : « N1 Club 2026-2027 » → « n1 club » (minuscules,
--    saison « 2026-2027 », « 2026/27 », « (saison 2026-2027) » retirée, espaces réduits). Le groupe de la saison suivante
--    (« N1 Club 2027-2028 », importé ou dupliqué) a la même clé : l'accès suit l'équipe tout seul (proposition 3), sans
--    retoucher le compte. Groupes qui comptent comme équipes : non supprimés, non archivés (l'ancienne saison, une fois
--    archivée, ne compte plus), ni privés ni « Mon staff », ni pôle ni sélection (membres calculés), créés par un
--    ADMINISTRATEUR (un encadrant ne peut pas élargir l'accès d'un autre en nommant un groupe comme une équipe).
--    Joueurs de l'équipe = membres (playerIds) des groupes de cette clé.
-- 3) MATCH OU ÉVÉNEMENT D'UNE ÉQUIPE (aucun champ à remplir) : l'équipe qui y a le PLUS de ses joueurs, parmi toutes les
--    équipes (égalité : toutes celles à égalité). Un match de N1 a ses 12 à 16 joueurs de N1 et 2 ou 3 U18 surclassés : il est
--    à la N1 ; un match U18 avec ces mêmes 2 ou 3 joueurs reste aux U18. Marche sur les matchs déjà importés et sur les
--    suivants, sans étiquette à poser. Un événement sans joueur d'une équipe n'est à aucune.
-- 4) CE QUE VOIT UN COMPTE LIMITÉ (règles de lecture, côté serveur) :
--      - joueurs : ceux de ses équipes, et tous les joueurs des MATCHS de ses équipes (les adversaires de ses matchs, et
--        seulement ceux-là : proposition 4) ; un autre événement (stage, tournoi, détection, entraînement, type inconnu ou
--        absent) n'ouvre aucun joueur hors de ses équipes (choix de Geoffroy : « ses joueurs N1 seuls ») ; plus les fiches
--        qu'il a créées (comme avant) ;
--      - mesures, « vu », « à revoir » (règle de 041 en plus), vidéos d'un joueur : celles de ces joueurs, plus les siennes ;
--      - AVIS : les siens, plus ceux écrits sur un match ou un événement de ses équipes ET sur un joueur qu'il voit (un avis
--        « hors liste » sur un joueur absent de la feuille reste caché). Les autres (avis d'un match U18, avis spontanés des
--        autres encadrants) restent cachés. Ses avis à lui sont lus par les administrateurs (ils voient tout) et
--        par les encadrants qui voient le joueur, comme avant (proposition 2) ;
--      - événements : ceux de ses équipes, ceux qu'il a créés, ceux dont il est participant ; PAS les événements « sans
--        organisateur » que voit tout le staff ; vidéos d'un événement : celles des événements de ses équipes (et les siennes) ;
--      - groupes : ceux de ses équipes, les siens, ceux dont il est participant.
--    Écritures (déclencheur hb_scope, 046/051) : un avis, une mesure, un « vu »… sur un joueur qu'il voit ; une fiche créée
--    par lui (elle reste la sienne), seulement dans un club (ou, sans club, un département) des joueurs de ses équipes.
--    IL N'ÉLARGIT JAMAIS CE QU'IL VOIT PAR SES PROPRES ÉCRITURES : dans le calcul de ce qu'il voit, les joueurs qu'il a
--    lui-même ajoutés à un groupe ou à un événement (addedBy, posé par le serveur) ne comptent pas, et les événements qu'il a
--    créés ne comptent que pour les joueurs déjà dans ses équipes. Notifications : celles qui mènent à une fiche ne lui partent pas (hb_scope_has, inchangé).
-- 5) MÊMES RÈGLES PARTOUT : hb_scope_of (046/047) ignore les affectations avec équipes : canaux du direct (hb_mes_canaux : pas
--    de canal du club pour un compte limité, il ne reçoit jamais une ligne d'un joueur U18 en direct), lecture par
--    périmètre (hb_lire_perimetre : compte avec équipes = lecture directe sous les règles), notifications, filet et registre
--    (qui lisent sous les règles) suivent. L'appli (src/perimeter.ts, même règle, testée par tools/test-perimetre.ts) lit
--    son périmètre par hb_my_perimeter : pour un compte avec équipes, en plus { equipes, limite, portee } (portee : empreinte
--    des joueurs, événements et groupes vus ; elle change quand un joueur entre dans l'équipe ou en sort, et l'appareil relit
--    alors depuis le début ou oublie, comme pour un changement de périmètre). Les comptes sans équipes reçoivent la même
--    réponse qu'avant (même signature : aucun appareil ne relit tout au passage du script).
-- 6) ACCEPTER UNE DEMANDE (087) : hb_accepter_demande prend p_equipes (null : tout le club, comme avant) ; l'affectation créée
--    les porte dès sa création (jamais un instant « tout le club »). Sans unité choisie, l'unité racine de la structure.
-- 7) PERFORMANCE : l'ensemble vu (joueurs, événements, groupes) est calculé UNE fois par transaction (réglage local
--    hb.equipes_cache, comme hb.scope_cache de 046), seulement pour un compte qui a des équipes ; pour les autres, deux
--    lectures par clé. Index GIN sur les joueurs des événements (événements candidats d'une équipe).
-- Hand seulement (proposition 5) : MyMove et Studio ne lisent pas ces tables.
-- Un prochain script qui reprend la liste des fonctions de l'appli (boucle « v_app » de 046) doit y garder hb_scope_limite,
-- hb_equipes_joueurs, hb_equipes_evenements, hb_equipes_groupes (règles de lecture).
-- Annulation : section « RETOUR ARRIÈRE » à la fin (commentée).

-- ---------- 1. Clé d'équipe, affectation avec équipes ----------

-- Nom d'un groupe → clé d'équipe (null : pas de nom). Même règle que l'appli (src/perimeter.ts, teamKey).
create or replace function public.hb_equipe_cle(p_nom text) returns text
language sql immutable set search_path = public as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(normalize(coalesce(p_nom, ''), NFC)),
          '\(?\s*(saison\s*)?(19|20)[0-9]{2}\s*[-/–]\s*((19|20)?[0-9]{2})\s*\)?', ' ', 'g'),
        '\s+', ' ', 'g'),
      '^[\s,;:·–-]+|[\s,;:·–-]+$', '', 'g'),
    '')
$$;

-- L'affectation porte-t-elle des équipes (data.equipes présent et non null) ?
create or replace function public.hb_affectation_equipes(p_data jsonb) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(jsonb_typeof(p_data -> 'equipes'), 'null') <> 'null'
$$;

create index if not exists hb_events_player_ids on public.hb_events using gin ((data -> 'playerIds'));

-- ---------- 2. Périmètre par unité : sans les affectations avec équipes (reprise de 047) ----------

create or replace function public.hb_scope_of(p_uid uuid)
returns table (all_ boolean, depts text[], clubs text[])
language sql stable security definer set search_path = public as $$
  with recursive
  assigned as (
    select u.id, u.data
      from public.hb_assignments a
      join public.hb_units u on u.id = a.data ->> 'unitId' and not u.deleted
     where not a.deleted and a.data ->> 'userId' = p_uid::text
       -- 089 : une affectation avec équipes ne donne pas son unité.
       and not public.hb_affectation_equipes(a.data)
  ),
  -- Unité sans territoire (pôle) : on remonte vers le parent le plus proche qui en a un.
  up (start_id, id, data, depth) as (
    select x.id, x.id, x.data, 0 from assigned x
    union all
    select up.start_id, p.id, p.data, up.depth + 1
      from up
      join public.hb_units p on p.id = up.data ->> 'parentId' and not p.deleted
     where up.depth < 20 and public.hb_unit_empty(up.id)
  ),
  mine as (
    select distinct on (start_id) id, data from up order by start_id, depth desc
  ),
  tree (id, data, club_root, path) as (
    select m.id, m.data, coalesce(btrim(m.data ->> 'clubNumber'), '') <> '', array[m.id] from mine m
    union all
    select c.id, c.data, t.club_root, t.path || c.id
      from tree t
      join public.hb_units c on c.data ->> 'parentId' = t.id and not c.deleted
     where c.id <> all (t.path) and cardinality(t.path) < 50
  ),
  d as (
    select x.d
      from tree t cross join lateral jsonb_array_elements_text(public.hb_arr(t.data -> 'departments')) x(d)
     where not t.club_root
    union
    select public.hb_player_dept(jsonb_build_object('clubCode', btrim(t.data ->> 'clubNumber')))
      from tree t
     where not t.club_root and coalesce(btrim(t.data ->> 'clubNumber'), '') <> ''
  ),
  c as (
    select distinct btrim(t.data ->> 'clubNumber') as c
      from tree t
     where t.club_root and coalesce(btrim(t.data ->> 'clubNumber'), '') <> ''
  )
  select
    exists (select 1 from public.hb_profiles where user_id = p_uid and role = 'admin')
      or exists (select 1 from assigned m left join public.hb_levels l on l.id = m.data ->> 'levelId'
                  where m.data ->> 'levelId' = 'niveau-federation'
                     or translate(lower(coalesce(l.data ->> 'name', '')), 'éèêÉ', 'eeee') like 'federation%'),
    coalesce((select array_agg(distinct d.d order by d.d) from d where coalesce(d.d, '') <> ''), '{}'::text[]),
    coalesce((select array_agg(c.c order by c.c) from c), '{}'::text[])
$$;

-- ---------- 3. Ce que donnent les équipes d'un compte ----------

-- Groupes qui comptent comme équipes (voir 2 de l'en-tête) : identifiant, clé, membres, et qui a ajouté chaque membre
-- (addedBy, posé par le serveur : 023, 054). Forme changée en cours d'écriture de ce script : supprimée d'abord (rejouable).
drop function if exists public.hb_groupes_equipes();
create or replace function public.hb_groupes_equipes()
returns table (id text, cle text, joueurs text[], ajouts jsonb)
language sql stable security definer set search_path = public as $$
  select g.id, public.hb_equipe_cle(g.data ->> 'name'),
         array(select distinct j from jsonb_array_elements_text(public.hb_arr(g.data -> 'playerIds')) j),
         case when jsonb_typeof(g.data -> 'addedBy') = 'object' then g.data -> 'addedBy' else '{}'::jsonb end
    from public.hb_groups g
   where not g.deleted
     -- Comparaisons sur le JSON (et non « ::boolean ») : une valeur mal formée (« "archived": "oui" », écrite par n'importe
     -- quel encadrant sur son groupe) ne fait jamais échouer le calcul de tous les comptes limités.
     and not coalesce(g.data -> 'archived' = 'true'::jsonb, false)
     and not coalesce(g.data -> 'private' = 'true'::jsonb, false)
     and not coalesce(g.data -> 'team' = 'true'::jsonb, false)
     and coalesce(g.data ->> 'poleUnitId', '') = ''
     and coalesce(jsonb_typeof(g.data -> 'selection'), 'null') = 'null'
     and public.hb_equipe_cle(g.data ->> 'name') is not null
     and exists (select 1 from public.hb_profiles p where p.user_id::text = g.data ->> 'createdBy' and p.role = 'admin')
$$;

-- { cles, limite, joueurs, evenements, groupes, sig } d'un compte. cles null : aucune affectation avec équipes (rien ne change
-- pour lui). sig : empreinte de ce qui est vu (l'appareil relit quand elle change).
create or replace function public.hb_equipes_portee(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_avec boolean;
  v_sans boolean;
  v_cles text[];
  v_joueurs text[];
  v_evts text[];
  v_grps text[];
  v_clubs text[];
  v_depts text[];
begin
  if p_uid is null or exists (select 1 from public.hb_profiles where user_id = p_uid and role = 'admin') then
    return jsonb_build_object('cles', null, 'limite', false);
  end if;
  select coalesce(bool_or(public.hb_affectation_equipes(a.data)), false), coalesce(bool_or(not public.hb_affectation_equipes(a.data)), false)
    into v_avec, v_sans
    from public.hb_assignments a
    join public.hb_units u on u.id = a.data ->> 'unitId' and not u.deleted
   where not a.deleted and a.data ->> 'userId' = p_uid::text;
  if not v_avec then return jsonb_build_object('cles', null, 'limite', false); end if;
  select coalesce(array_agg(distinct k order by k) filter (where k is not null), '{}'::text[]) into v_cles
    from public.hb_assignments a
    join public.hb_units u on u.id = a.data ->> 'unitId' and not u.deleted
    cross join lateral (select public.hb_equipe_cle(x) as k
                          from jsonb_array_elements(public.hb_arr(a.data -> 'equipes')) e(v)
                          cross join lateral (select case when jsonb_typeof(e.v) = 'string' then e.v #>> '{}' end) s(x)) kk
   where not a.deleted and a.data ->> 'userId' = p_uid::text and public.hb_affectation_equipes(a.data);

  -- Ses propres écritures ne comptent pas (B1) : un joueur qu'il a ajouté (addedBy = lui) n'est membre de rien et ne compte
  -- sur aucun événement ; sur un événement qu'il a créé, seuls comptent les joueurs déjà dans ses équipes.
  with g as materialized (select * from public.hb_groupes_equipes()),
  gj as materialized (
    select g.id, g.cle, j from g cross join unnest(g.joueurs) j
     where coalesce(g.ajouts ->> j, '') is distinct from p_uid::text),
  mes as (select g.id from g where g.cle = any (v_cles)),
  membres as (select distinct gj.j from gj where gj.cle = any (v_cles)),
  appart as (select distinct gj.cle, gj.j from gj),
  -- Événements candidats : au moins un joueur de ses équipes (index GIN hb_events_player_ids).
  cand as (
    select e.id, e.data from public.hb_events e
     where not e.deleted and (e.data -> 'playerIds') ?| coalesce((select array_agg(j) from membres), '{}'::text[])),
  evj as materialized (
    select c.id, p.j from cand c
      cross join lateral jsonb_array_elements_text(public.hb_arr(c.data -> 'playerIds')) p(j)
     where coalesce(c.data -> 'addedBy' ->> p.j, '') is distinct from p_uid::text
       and (coalesce(c.data ->> 'createdBy', '') is distinct from p_uid::text or p.j in (select j from membres))),
  cpt as (
    select evj.id, a.cle, count(distinct evj.j) as n
      from evj join appart a on a.j = evj.j
     group by evj.id, a.cle),
  dom as (
    select distinct c.id from cpt c
     where c.cle = any (v_cles) and c.n = (select max(c2.n) from cpt c2 where c2.id = c.id))
  select
    coalesce((select array_agg(x order by x) from (
       select j as x from membres
       union
       -- Seuls les MATCHS ouvrent l'adversaire (choix de Geoffroy) : stage, tournoi, détection, entraînement, type inconnu
       -- ou absent : l'événement reste à ses équipes (lui, ses avis sur ses joueurs, ses vidéos), mais aucun autre joueur.
       select evj.j from evj join dom d on d.id = evj.id join cand c on c.id = evj.id
        where c.data ->> 'type' = 'match') s), '{}'::text[]),
    coalesce((select array_agg(id order by id) from dom), '{}'::text[]),
    coalesce((select array_agg(id order by id) from mes), '{}'::text[]),
    -- D2 : clubs et départements des joueurs de ses équipes (fiches qu'il peut créer).
    coalesce((select array_agg(distinct p.scope_club order by p.scope_club) from public.hb_players p
               where p.id in (select j from membres) and not p.deleted and p.scope_club is not null), '{}'::text[]),
    coalesce((select array_agg(distinct p.scope_dept order by p.scope_dept) from public.hb_players p
               where p.id in (select j from membres) and not p.deleted and p.scope_dept is not null), '{}'::text[])
    into v_joueurs, v_evts, v_grps, v_clubs, v_depts;

  return jsonb_build_object(
    'cles', to_jsonb(v_cles), 'limite', not v_sans,
    'joueurs', to_jsonb(v_joueurs), 'evenements', to_jsonb(v_evts), 'groupes', to_jsonb(v_grps),
    'clubs', to_jsonb(v_clubs), 'depts', to_jsonb(v_depts),
    'sig', md5(array_to_string(v_cles, ',') || '|' || array_to_string(v_joueurs, ',') || '|' || array_to_string(v_evts, ',')
               || '|' || array_to_string(v_grps, ',')));
end $$;

-- Celle du compte connecté, gardée pour la transaction (comme hb_my_scope, 046).
create or replace function public.hb_mes_equipes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cache text;
  v jsonb;
begin
  if v_uid is null then return jsonb_build_object('cles', null, 'limite', false); end if;
  v_cache := current_setting('hb.equipes_cache', true);
  if coalesce(v_cache, '') <> '' then
    v := v_cache::jsonb;
    if v ->> 'uid' = v_uid::text then return v; end if;
  end if;
  v := public.hb_equipes_portee(v_uid) || jsonb_build_object('uid', v_uid);
  perform set_config('hb.equipes_cache', v::text, true);
  return v;
end $$;

-- Pour les règles de lecture, toujours appelées sous la forme (select …) : une seule évaluation par requête.
create or replace function public.hb_scope_limite() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.hb_mes_equipes() ->> 'limite')::boolean, false)
$$;
-- Le compte a-t-il des équipes (au moins une affectation avec équipes) ? Pour hb_lire_perimetre (SECURITY INVOKER).
create or replace function public.hb_scope_avec_equipes() returns boolean
language sql stable security definer set search_path = public as $$
  select jsonb_typeof(public.hb_mes_equipes() -> 'cles') = 'array'
$$;
create or replace function public.hb_equipes_joueurs() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array(select jsonb_array_elements_text(public.hb_arr(public.hb_mes_equipes() -> 'joueurs'))), '{}'::text[])
$$;
create or replace function public.hb_equipes_evenements() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array(select jsonb_array_elements_text(public.hb_arr(public.hb_mes_equipes() -> 'evenements'))), '{}'::text[])
$$;
create or replace function public.hb_equipes_groupes() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array(select jsonb_array_elements_text(public.hb_arr(public.hb_mes_equipes() -> 'groupes'))), '{}'::text[])
$$;

-- Pour l'appli : son périmètre (046) ; avec des équipes, en plus { equipes (clés), limite, portee (empreinte) }. Sans équipes :
-- la réponse d'avant, à l'identique.
create or replace function public.hb_my_perimeter() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when not public.hb_has_role() then jsonb_build_object('all', false, 'depts', '[]'::jsonb, 'clubs', '[]'::jsonb)
    else (public.hb_my_scope() - 'uid')
         || (select case when jsonb_typeof(e -> 'cles') = 'array'
                         then jsonb_build_object('equipes', e -> 'cles', 'limite', e -> 'limite', 'portee', e -> 'sig')
                         else '{}'::jsonb end
               from (select public.hb_mes_equipes() as e) s)
  end
$$;

-- ---------- 4. Écritures : joueurs de ses équipes (reprise de 051) ----------

create or replace function public.hb_scope_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_scope jsonb;
  v_depts text[];
  v_clubs text[];
  v_pid text;
  v_owner text;
  v_in_new boolean;
  v_in_old boolean;
  v_only text[];
  v_exists boolean;
  v_equipe boolean;
  v_eq_clubs text[];
  v_eq_depts text[];
begin
  -- a) Département et club de la ligne.
  if tg_table_name = 'hb_players' then
    if tg_op = 'UPDATE' and coalesce((new.data ->> 'purged')::boolean, false) then
      -- Fiche effacée (il ne reste que l'identifiant) : elle garde son périmètre, l'effacement arrive aux bons appareils.
      new.scope_dept := old.scope_dept;
      new.scope_club := old.scope_club;
    else
      new.scope_dept := public.hb_player_dept(new.data);
      new.scope_club := public.hb_player_club(new.data);
    end if;
  else
    v_pid := case tg_table_name
      when 'hb_videos' then case when new.data ->> 'targetKind' = 'player' then new.data ->> 'targetId' end
      when 'hb_follows' then case when new.data ->> 'kind' = 'player' then new.data ->> 'targetId' end
      else new.data ->> 'playerId' end;
    new.scope_dept := null;
    new.scope_club := null;
    if v_pid is not null then
      select p.scope_dept, p.scope_club, p.data ->> 'createdBy' into new.scope_dept, new.scope_club, v_owner
        from public.hb_players p where p.id = v_pid;
    end if;
  end if;

  -- b) Contrôle : seulement un compte connecté, et pas les cascades d'un autre déclencheur (fusion, suivi d'un joueur…).
  if v_uid is null or pg_trigger_depth() > 1 then return new; end if;
  -- Espace joueur (051) : le jeune écrit sa lettre sur sa fiche ; aucun périmètre à vérifier.
  if current_setting('hb.player_self', true) = '1' then return new; end if;
  v_scope := public.hb_my_scope();
  if coalesce((v_scope ->> 'all')::boolean, false) then return new; end if;
  v_depts := array(select jsonb_array_elements_text(v_scope -> 'depts'));
  v_clubs := array(select jsonb_array_elements_text(v_scope -> 'clubs'));
  -- 089 : joueur vu par ses équipes (le joueur de la ligne, ou la fiche elle-même).
  v_equipe := coalesce(case when tg_table_name = 'hb_players' then new.id else v_pid end = any (public.hb_equipes_joueurs()), false);
  v_in_new := coalesce(new.scope_dept = any (v_depts), false) or coalesce(new.scope_club = any (v_clubs), false) or v_equipe;
  -- hb_upsert écrit par « insert … on conflict do update » : pour une ligne qui existe déjà, c'est le passage « update »
  -- (anciennes valeurs connues) qui décide ; ici, rien n'est changé ni refusé.
  if tg_op = 'INSERT' then
    execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into v_exists using new.id;
    if v_exists then return new; end if;
  end if;

  if tg_table_name = 'hb_players' then
    if tg_op = 'INSERT' then
      if v_in_new then return new; end if;
      -- 089 : compte limité à ses équipes : une fiche qu'il crée reste la sienne (il la voit, les administrateurs aussi), mais
      -- seulement dans un club des joueurs de ses équipes, ou, sans club, dans un de leurs départements (département inconnu :
      -- posé s'il n'y en a qu'un). Ailleurs : refusée.
      if public.hb_scope_limite() then
        v_eq_clubs := array(select jsonb_array_elements_text(public.hb_arr(public.hb_mes_equipes() -> 'clubs')));
        v_eq_depts := array(select jsonb_array_elements_text(public.hb_arr(public.hb_mes_equipes() -> 'depts')));
        if new.scope_club is not null then
          if new.scope_club = any (v_eq_clubs) then return new; end if;
          return null;
        end if;
        if new.scope_dept is null then
          if cardinality(v_eq_depts) = 1 then
            new.data := new.data || jsonb_build_object('department', v_eq_depts[1]);
            new.scope_dept := v_eq_depts[1];
          end if;
          return new;
        end if;
        if new.scope_dept = any (v_eq_depts) then return new; end if;
        return null;
      end if;
      -- Fiche SANS club ni licence (joueur repéré en tournoi, fiche proposée) : acceptée si son département est couvert par
      -- le périmètre (départements de ses clubs compris : un compte de club propose dans son département). Département
      -- inconnu aussi : alors, s'il n'y a qu'un département couvert, il est posé sur la fiche.
      if new.scope_club is null and cardinality(v_depts) + cardinality(v_clubs) > 0 then
        select array_agg(distinct x) into v_only
          from (select unnest(v_depts) as x
                union select public.hb_player_dept(jsonb_build_object('clubCode', c)) from unnest(v_clubs) c) s
         where coalesce(x, '') <> '';
        if new.scope_dept is null then
          if cardinality(v_only) = 1 then
            new.data := new.data || jsonb_build_object('department', v_only[1]);
            new.scope_dept := v_only[1];
          end if;
          return new;
        end if;
        if new.scope_dept = any (v_only) then return new; end if;
      end if;
      return null;
    end if;
    -- Modification : fiche de son périmètre (ou de ses équipes, ou créée par lui), qui y reste (ou dont le périmètre ne change pas).
    v_in_old := coalesce(old.scope_dept = any (v_depts), false) or coalesce(old.scope_club = any (v_clubs), false) or v_equipe;
    if not (v_in_old or coalesce(old.data ->> 'createdBy' = v_uid::text, false)) then return null; end if;
    if v_in_new then return new; end if;
    if new.scope_dept is not distinct from old.scope_dept and new.scope_club is not distinct from old.scope_club then return new; end if;
    return null;
  end if;

  -- Ligne rattachée : sans joueur visé (vidéo d'un événement, suivi d'un groupe) : pas de contrôle de périmètre.
  if v_pid is null then return new; end if;
  -- Joueur visible (périmètre, équipes, ou fiche créée par lui).
  if v_in_new or v_owner = v_uid::text then return new; end if;
  -- Sa propre ligne, même si le joueur est sorti de son périmètre depuis.
  if tg_op = 'UPDATE' and old.data ->> 'createdBy' = v_uid::text then return new; end if;
  return null;
end $$;

-- ---------- 5. Accepter une demande d'accès avec des équipes (reprise de 087) ----------

-- Signature d'avant (sans p_equipes) retirée : deux versions feraient hésiter le serveur d'API sur un appel sans p_equipes.
drop function if exists public.hb_accepter_demande(uuid, text, text[], text[], text);

create or replace function public.hb_accepter_demande(
  p_id uuid, p_role text, p_unites text[] default '{}', p_departements text[] default '{}', p_nom text default null,
  p_equipes text[] default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  d public.hb_demandes_acces;
  v_id uuid;
  v_name text;
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_unit text;
  v_unites text[];
  v_equipes jsonb;
  v_ligne text;
  v_data jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_rejected jsonb;
begin
  perform public.hb_member_guard(null); -- administrateurs seulement
  if p_role is null or p_role not in ('preparateur', 'observateur') then
    raise exception 'Depuis une demande d’accès, on ouvre seulement un accès encadrant ou observateur';
  end if;
  -- 089 : équipes (noms sans saison, sans doublon) ; null : tout ce que donnent les unités, comme avant.
  if p_equipes is not null then
    select coalesce(jsonb_agg(x order by x), '[]'::jsonb) into v_equipes
      from (select distinct left(btrim(e), 100) as x from unnest(p_equipes) e where btrim(coalesce(e, '')) <> '') s;
    if jsonb_array_length(v_equipes) = 0 then raise exception 'Choisis au moins une équipe'; end if;
    if jsonb_array_length(v_equipes) > 50 then raise exception 'Trop d’équipes'; end if;
  end if;
  select * into d from public.hb_demandes_acces where id = p_id for update;
  if not found then raise exception 'Demande introuvable'; end if;
  if d.statut = 'acceptee' then raise exception 'Demande déjà acceptée'; end if;
  v_name := coalesce(nullif(btrim(p_nom), ''), d.nom, split_part(d.email, '@', 1));
  perform public.hb_member_check(d.email, null, v_name);

  -- Un compte existe déjà (relié, ou à cette adresse) : rien n'est changé sur lui ; la demande est servie et reliée.
  v_id := public.hb_compte_nextar_compte(d.sub, d.email);
  -- 089 : avec des équipes, refusé (jamais « tout le club » en silence) : on règle ce qu'il voit sur son compte existant.
  if v_id is not null and v_equipes is not null then
    raise exception 'Ce compte existe déjà : règle « Ce qu’il voit » sur sa carte (Réglages → Utilisateurs), puis accepte avec « Tout le club » pour relier la demande'
      using errcode = 'P0001', hint = 'compte_existe';
  end if;
  if v_id is not null then
    perform public.hb_compte_nextar_lier(d.sub, v_id);
    update public.hb_demandes_acces
       set statut = 'acceptee', traitee_le = now(), traitee_par = auth.uid(), mise_a_jour_le = now(), user_id = v_id
     where id = p_id;
    return jsonb_build_object('user_id', v_id, 'deja', true);
  end if;

  v_unites := array(select distinct btrim(u) from unnest(coalesce(p_unites, '{}')) u where btrim(u) <> '');
  -- 089 : des équipes sans unité choisie : l'unité racine de la structure (l'affectation ne sert alors qu'à porter les équipes).
  if v_equipes is not null and cardinality(v_unites) = 0 then
    v_unites := array(select u.id from public.hb_units u where not u.deleted and coalesce(u.data ->> 'parentId', '') = ''
                       order by (coalesce(btrim(u.data ->> 'clubNumber'), '') = ''), u.data ->> 'name', u.id limit 1);
    if cardinality(v_unites) = 0 then raise exception 'La structure n’a pas encore d’unité : rien n’a été créé'; end if;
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
                       'origine', jsonb_build_array(null, 'demande d’accès (compte Nextar)'))
    || case when v_equipes is not null then jsonb_build_object('equipes', jsonb_build_array(null, v_equipes)) else '{}'::jsonb end);

  -- Affectations (périmètre, 046) : par hb_upsert, comme Réglages → Structure (contrôles hb_structure_ok, nom posé par le
  -- serveur, journal). Une unité inconnue ou supprimée : tout est annulé.
  foreach v_unit in array v_unites loop
    v_ligne := gen_random_uuid()::text;
    -- Même forme que l'appli (src/sync.ts) : la ligne entière dans « data », identifiant compris.
    v_data := jsonb_build_object('id', v_ligne, 'userId', v_id::text, 'unitId', v_unit, 'role', p_role, 'updatedAt', v_now);
    if v_equipes is not null then v_data := v_data || jsonb_build_object('equipes', v_equipes); end if;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'id', v_ligne, 'data', v_data, 'updated_at_client', v_now, 'deleted', false));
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

-- ---------- 6. Lecture par périmètre : compte avec équipes = lecture directe sous les règles (reprise de 066) ----------

create or replace function public.hb_lire_perimetre(p_table text, p_curseur timestamptz, p_limite integer default 1000)
returns table (id text, data jsonb, server_updated_at timestamptz)
language plpgsql stable security invoker set search_path = public, pg_temp set enable_bitmapscan = off as $$
declare
  v_lim integer := least(greatest(coalesce(p_limite, 1000), 1), 1000);
  v_cur timestamptz := coalesce(p_curseur, '-infinity'::timestamptz);
  v_rel text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_table is null or p_table not in ('players', 'measurements', 'evaluations', 'seen') then
    raise exception 'hb_lire_perimetre : table non prise en charge (%)', coalesce(p_table, 'null');
  end if;
  v_rel := 'hb_' || p_table;
  -- Tout est visible (administrateur, niveau Fédération) : la lecture directe, celle d'avant (index hb_<table>_sua).
  -- 089 : compte avec équipes aussi (ses joueurs ne sont ni un club ni un département : les branches d'index ci-dessous ne
  -- les trouveraient pas) ; les règles de lecture font le tri.
  if public.hb_scope_all() or public.hb_scope_avec_equipes() then
    return query execute format(
      'select t.id, t.data, t.server_updated_at from public.%I t
        where t.server_updated_at >= $1 order by t.server_updated_at, t.id limit $2', v_rel)
      using v_cur, v_lim;
    return;
  end if;
  -- Sinon : clubs, départements, auteur (et fiche ou mesures du compte joueur), chacun par son index ; les règles de lecture filtrent
  -- chaque branche. $3 / $4 / $5 / $6 : le périmètre et l'identité du compte connecté, calculés ici, jamais par l'appareil.
  return query execute format($f$
    select u.id, u.data, u.server_updated_at
      from (
        select distinct on (x.server_updated_at, x.id) x.id, x.data, x.server_updated_at
          from (
            select c.id, c.data, c.server_updated_at
              from unnest($3::text[]) k(v)
              cross join lateral (
                select t.id, t.data, t.server_updated_at from public.%1$I t
                 where t.scope_club = k.v and t.server_updated_at >= $1
                 order by t.server_updated_at, t.id limit $2) c
            union all
            select d.id, d.data, d.server_updated_at
              from unnest($4::text[]) k(v)
              cross join lateral (
                select t.id, t.data, t.server_updated_at from public.%1$I t
                 where t.scope_dept = k.v and t.server_updated_at >= $1
                 order by t.server_updated_at, t.id limit $2) d
            union all
            (select t.id, t.data, t.server_updated_at from public.%1$I t
              where t.created_by = $5 and t.server_updated_at >= $1
              order by t.server_updated_at, t.id limit $2)
            %2$s
          ) x
         order by x.server_updated_at, x.id
      ) u
     order by u.server_updated_at, u.id
     limit $2
  $f$, v_rel,
    -- Compte joueur (051) : sa fiche (règle player_self_read) ; ses mesures (066, règle player_measurements_read : index
    -- hb_measurements_player de 046). Pour les autres comptes, $6 est null : rien.
    case p_table
      when 'players' then
        'union all (select t.id, t.data, t.server_updated_at from public.hb_players t where t.id = $6 and t.server_updated_at >= $1)'
      when 'measurements' then
        'union all (select t.id, t.data, t.server_updated_at from public.hb_measurements t
                     where t.data ->> ''playerId'' = $6 and t.server_updated_at >= $1
                     order by t.server_updated_at, t.id limit $2)'
      else '' end)
    using v_cur, v_lim, public.hb_scope_clubs(), public.hb_scope_depts(), auth.uid()::text, public.hb_my_player_id();
end $$;

-- ---------- 7. Règles de lecture ----------
-- Celles de 046 (joueurs et lignes rattachées), 048 (événements), 034 (groupes), avec une branche « équipes » de plus ; pour
-- un compte sans équipes, les fonctions ci-dessus rendent des listes vides et « limite » faux : mêmes lignes qu'avant.

do $$
declare
  v_scope text := '((select public.hb_scope_all())
        or scope_dept = any ((select public.hb_scope_depts())::text[])
        or scope_club = any ((select public.hb_scope_clubs())::text[])
        or data ->> ''createdBy'' = (select auth.uid())::text';
  v_eq text := '(select public.hb_equipes_joueurs())::text[]';
begin
  execute format('drop policy if exists "staff_read" on public.hb_players;
    create policy "staff_read" on public.hb_players for select to authenticated using (
      (select public.hb_has_role()) and %1$s or id = any (%2$s)));', v_scope, v_eq);
  execute format('drop policy if exists "staff_read" on public.hb_measurements;
    create policy "staff_read" on public.hb_measurements for select to authenticated using (
      (select public.hb_has_role()) and %1$s or data ->> ''playerId'' = any (%2$s)));', v_scope, v_eq);
  execute format('drop policy if exists "staff_read" on public.hb_seen;
    create policy "staff_read" on public.hb_seen for select to authenticated using (
      (select public.hb_has_role()) and %1$s or data ->> ''playerId'' = any (%2$s)));', v_scope, v_eq);
  -- Avis : ceux d'un match ou d'un événement de ses équipes (pas tous ceux de ses joueurs : C de la maquette), et sur un
  -- joueur qu'il voit (un avis « hors liste » sur un joueur absent de la feuille reste caché).
  execute format('drop policy if exists "staff_read" on public.hb_evaluations;
    create policy "staff_read" on public.hb_evaluations for select to authenticated using (
      (select public.hb_has_role()) and %1$s or (data ->> ''eventId'' = any ((select public.hb_equipes_evenements())::text[])
        and data ->> ''playerId'' = any (%2$s))));', v_scope, v_eq);
  -- « À revoir » : en plus, la règle de 041 (son auteur, son staff, les administrateurs).
  execute format('drop policy if exists "staff_read" on public.hb_rewatch;
    create policy "staff_read" on public.hb_rewatch for select to authenticated using (
      (select public.hb_has_role()) and %1$s or data ->> ''playerId'' = any (%2$s)) and public.hb_rewatch_readable(data));', v_scope, v_eq);
  -- Vidéos : celles d'un événement restent visibles par tout le staff, sauf pour un compte limité (événements de ses équipes).
  execute format('drop policy if exists "staff_read" on public.hb_videos;
    create policy "staff_read" on public.hb_videos for select to authenticated using (
      (select public.hb_has_role()) and (
        (data ->> ''targetKind'' is distinct from ''player''
          and (not (select public.hb_scope_limite())
               or (data ->> ''targetKind'' = ''event'' and data ->> ''targetId'' = any ((select public.hb_equipes_evenements())::text[]))))
        or %1$s or (data ->> ''targetKind'' = ''player'' and data ->> ''targetId'' = any (%2$s)))));', v_scope, v_eq);
end $$;

drop policy if exists "staff_read" on public.hb_events;
create policy "staff_read" on public.hb_events for select to authenticated using (
  (select public.hb_has_role()) and (
    (select public.hb_scope_all())
    or (scope_dept is null and not (select public.hb_scope_limite()))
    or (cardinality(scope_dept) > 0 and scope_dept <@ (select public.hb_scope_depts()))
    or (cardinality(scope_club) > 0 and scope_club <@ (select public.hb_scope_clubs()))
    or players_dept && (select public.hb_scope_depts())
    or players_club && (select public.hb_scope_clubs())
    or data ->> 'createdBy' = (select auth.uid())::text
    or public.hb_is_participant(data)
    or id = any ((select public.hb_equipes_evenements())::text[])));

drop policy if exists "staff_read" on public.hb_groups;
create policy "staff_read" on public.hb_groups for select to authenticated using (
  (select public.hb_has_role()) and (
    data ->> 'createdBy' = (select auth.uid())::text
    or (not coalesce((data ->> 'private')::boolean, false)
        and ((not coalesce((data ->> 'team')::boolean, false)
              and (not (select public.hb_scope_limite()) or id = any ((select public.hb_equipes_groupes())::text[])))
             or coalesce(data -> 'editors', '[]'::jsonb) ? (select auth.uid())::text
             or (data ? 'teams' and public.hb_is_participant(data))))));

-- ---------- 8. Droits des fonctions ----------
-- Règles de lecture (appelées avec les droits du compte) : comptes connectés. Le reste : le serveur seul.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('hb_equipe_cle', 'hb_affectation_equipes', 'hb_groupes_equipes', 'hb_equipes_portee', 'hb_mes_equipes',
                         'hb_scope_limite', 'hb_scope_avec_equipes', 'hb_equipes_joueurs', 'hb_equipes_evenements', 'hb_equipes_groupes')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname in ('hb_scope_limite', 'hb_scope_avec_equipes', 'hb_equipes_joueurs', 'hb_equipes_evenements', 'hb_equipes_groupes') then
      execute format('grant execute on function %s to authenticated', f.sig);
    else
      execute format('revoke all on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;
revoke all on function public.hb_accepter_demande(uuid, text, text[], text[], text, text[]) from public, anon;
grant execute on function public.hb_accepter_demande(uuid, text, text[], text[], text, text[]) to authenticated;

-- hb_scope_of a changé (061) : droits du direct gardés recalculés.
do $$
begin
  if to_regprocedure('public.hb_droits_invalider()') is not null then perform public.hb_droits_invalider(); end if;
end $$;

-- Le serveur d'API relit le schéma (nouvelle signature de hb_accepter_demande), comme 076.
notify pgrst, 'reload schema';

-- ---------- Vérification ----------
select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
          and proname in ('hb_equipe_cle', 'hb_groupes_equipes', 'hb_equipes_portee', 'hb_mes_equipes', 'hb_scope_limite',
                          'hb_scope_avec_equipes', 'hb_equipes_joueurs', 'hb_equipes_evenements', 'hb_equipes_groupes')) as fonctions_9,
       (select count(*) from pg_policies where schemaname = 'public' and policyname = 'staff_read'
          and tablename in ('hb_players', 'hb_measurements', 'hb_seen', 'hb_evaluations', 'hb_rewatch', 'hb_videos', 'hb_events', 'hb_groups')
          and qual like '%hb_equipes_%') as regles_8,
       public.hb_equipe_cle('N1 Club 2026-2027') = public.hb_equipe_cle('N1 Club 2027-2028') as cle_suit_la_saison,
       (select count(*) from public.hb_assignments where not deleted and public.hb_affectation_equipes(data)) as affectations_avec_equipes,
       (select count(*) from public.hb_groupes_equipes()) as groupes_equipes;

-- Équipes proposées (à lire, pas à diffuser) :
-- select cle, count(*) as groupes, sum(cardinality(joueurs)) as joueurs from public.hb_groupes_equipes() group by 1 order by 1;
-- Ce que voit un compte (remplacer <uuid>) :
-- select jsonb_build_object('cles', e -> 'cles', 'limite', e -> 'limite', 'joueurs', jsonb_array_length(e -> 'joueurs'),
--        'evenements', jsonb_array_length(e -> 'evenements')) from (select public.hb_equipes_portee('<uuid>') as e) s;

-- ---------- RETOUR ARRIÈRE (à décommenter) ----------
-- JAMAIS « retirer les équipes » (data - 'equipes') : chaque compte limité deviendrait « Tout le club ». Les affectations
-- avec équipes sont SUPPRIMÉES (le compte limité ne voit plus rien, jusqu'à ce qu'un administrateur lui redonne un accès),
-- puis, dans une SECONDE transaction, leur heure serveur est relevée pour que les appareils relisent (078b). Sans affectation
-- avec équipes, les fonctions de ce script rendent exactement ce que rendaient celles d'avant (hb_scope_of, hb_scope_row,
-- hb_lire_perimetre, hb_my_perimeter, hb_accepter_demande gardent leur nouvelle forme, sans effet). Puis les règles d'avant.
-- create temporary table t089_retour on commit preserve rows as
--   select id from public.hb_assignments where not deleted and public.hb_affectation_equipes(data);
-- update public.hb_assignments a
--    set deleted = true, data = a.data || jsonb_build_object('deleted', true, 'updatedAt', (extract(epoch from clock_timestamp()) * 1000)::bigint)
--  where a.id in (select id from t089_retour);
-- -- seconde transaction :
-- update public.hb_assignments a set server_updated_at = clock_timestamp() where a.id in (select id from t089_retour);
-- do $$
-- declare
--   t text;
--   v_scope text := '((select public.hb_scope_all())
--         or scope_dept = any ((select public.hb_scope_depts())::text[])
--         or scope_club = any ((select public.hb_scope_clubs())::text[])
--         or data ->> ''createdBy'' = (select auth.uid())::text)';
-- begin
--   foreach t in array array['players', 'measurements', 'evaluations', 'seen'] loop
--     execute format('drop policy if exists "staff_read" on public.hb_%1$s;
--       create policy "staff_read" on public.hb_%1$s for select to authenticated using ((select public.hb_has_role()) and %2$s);', t, v_scope);
--   end loop;
--   execute format('drop policy if exists "staff_read" on public.hb_rewatch;
--     create policy "staff_read" on public.hb_rewatch for select to authenticated using (
--       (select public.hb_has_role()) and %1$s and public.hb_rewatch_readable(data));', v_scope);
--   execute format('drop policy if exists "staff_read" on public.hb_videos;
--     create policy "staff_read" on public.hb_videos for select to authenticated using (
--       (select public.hb_has_role()) and (data ->> ''targetKind'' is distinct from ''player'' or %1$s));', v_scope);
-- end $$;
-- drop policy if exists "staff_read" on public.hb_events;
-- create policy "staff_read" on public.hb_events for select to authenticated using (
--   (select public.hb_has_role()) and ((select public.hb_scope_all()) or scope_dept is null
--     or (cardinality(scope_dept) > 0 and scope_dept <@ (select public.hb_scope_depts()))
--     or (cardinality(scope_club) > 0 and scope_club <@ (select public.hb_scope_clubs()))
--     or players_dept && (select public.hb_scope_depts()) or players_club && (select public.hb_scope_clubs())
--     or data ->> 'createdBy' = (select auth.uid())::text or public.hb_is_participant(data)));
-- drop policy if exists "staff_read" on public.hb_groups;
-- create policy "staff_read" on public.hb_groups for select to authenticated using (
--   (select public.hb_has_role()) and (data ->> 'createdBy' = (select auth.uid())::text
--     or (not coalesce((data ->> 'private')::boolean, false)
--         and (not coalesce((data ->> 'team')::boolean, false)
--              or coalesce(data -> 'editors', '[]'::jsonb) ? (select auth.uid())::text
--              or (data ? 'teams' and public.hb_is_participant(data))))));
-- drop index if exists public.hb_events_player_ids;
