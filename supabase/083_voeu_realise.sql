-- HandBase / Nextar : « MES VŒUX » (ex-Lampe d'Aladin, 074), LE VŒU RÉALISÉ (09/12, Geoffroy : « oui, prépare le vœu
-- réalisé ») — les encadrants choisissent lequel des 3 vœux d'un jeune se réalise ; c'est lui que l'étoile filante éclaire
-- (src/components/WishStar.tsx : au centre, en or ; les deux autres restent là, plus petits).
-- À passer APRÈS 074_lampe.sql, avec outils/appliquer-sql.sh (serveur maison) : base hand d'abord (vérifier avec la requête
-- de contrôle en fin de fichier), puis les autres. Peut être relancé sans risque (add column if not exists, drop constraint
-- if exists, create or replace).
-- RELANCER 083 APRÈS 074 : deux fonctions de 074 sont REPRISES ici à l'identique, sauf les lignes « -- 083 » ajoutées (la
-- ligne « voeux » d'avant perd seulement sa parenthèse fermante) : hb_lampe_moi (rend en plus « realise ») et hb_lampe_groupe
-- (rend en plus « voeuRealise » = true, et « realise » / « realiseAt » par fiche). Si 074 est relancé plus tard, ces deux
-- fonctions reviennent à 074 (sans le vœu réalisé) : relancer alors 083.
-- ADDITIF : trois colonnes sur hb_lampe (table de 074, PAS synchronisée), une règle de forme, une fonction. Ni hb_upsert, ni
-- hb_stamp / hb_log / hb_touch, ni la synchronisation, ni hb_lampe_coach / hb_lampe_voeux, ni aucune table synchronisée ne
-- sont touchés (tools/essai-sql-083 compare les empreintes avant et après).
-- L'appli marche AVANT ce script : sans le drapeau « voeuRealise » de hb_lampe_groupe, pas de bouton « C'est ce vœu qui se
-- réalise » ; sans « realise » dans les réponses, pas de vœu réalisé ; fonction absente (PGRST202) ou colonne absente
-- (42703) : repli silencieux, aucun message.
--
-- PRINCIPE
--  - Une ligne hb_lampe par jeune et par saison (074) : realise = identifiant d'un des vœux CHOISIS par le jeune cette saison
--    (colonne voeux), realise_at / realise_by = quand et qui (null : pas encore de vœu réalisé). Les deux autres vœux ne sont
--    jamais présentés comme perdus : l'appli les montre toujours, plus petits.
--  - ÉCRITURE : hb_lampe_realise(p_player_id, p_voeu) → le vœu réalisé gardé (null : annulé). EXACTEMENT les droits de
--    hb_lampe_coach (074, points des encadrants) : compte connecté administrateur ou préparateur (hb_profiles) qui lit le
--    wellness de la fiche (hb_wellness_staff_lit) ; sinon refus joueur_inconnu (même refus pour tout le reste) ; lampe fermée :
--    lampe_fermee. Le vœu doit être un des vœux choisis par le jeune cette saison : sinon voeu_inconnu. p_voeu null : annule.
--  - LECTURE : hb_lampe_moi (le jeune) et hb_lampe_groupe (staff du groupe : page « Vœux du groupe » et carte de la fiche)
--    rendent « realise » seulement s'il est encore parmi ses vœux (s'il change ses vœux, l'ancien vœu réalisé ne s'affiche
--    plus ; il revient s'il le choisit à nouveau). L'appli ne propose plus au jeune de changer ses vœux une fois un vœu
--    réalisé (le serveur le permet encore : hb_lampe_voeux n'est pas touchée).
-- Retour arrière : section « RETOUR ARRIÈRE » à la fin (commentée) : relancer d'abord hb_lampe_moi et hb_lampe_groupe depuis 074.

-- ---------- 0. Prérequis ----------
do $$
begin
  if to_regclass('public.hb_lampe') is null or to_regprocedure('public.hb_lampe_coach(text, jsonb)') is null
     or to_regprocedure('public.hb_lampe_groupe(text)') is null or to_regprocedure('public.hb_lampe_moi()') is null then
    raise exception '083 demande 074 (hb_lampe, hb_lampe_moi, hb_lampe_groupe, hb_lampe_coach) : passer d''abord 074_lampe.sql.';
  end if;
end $$;

-- ---------- 1. Colonnes ----------

alter table public.hb_lampe add column if not exists realise text;
alter table public.hb_lampe add column if not exists realise_at timestamptz;
alter table public.hb_lampe add column if not exists realise_by uuid;
alter table public.hb_lampe drop constraint if exists hb_lampe_realise_forme;
alter table public.hb_lampe add constraint hb_lampe_realise_forme check (realise is null or realise ~ '^[a-z0-9_-]{1,32}$');

-- ---------- 2. Le staff pose (ou annule) le vœu réalisé ----------

create or replace function public.hb_lampe_realise(p_player_id text, p_voeu text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_saison int := public.hb_lp_saison(public.hb_wl_auj());
  v_voeux jsonb;
begin
  -- Droits : exactement ceux de hb_lampe_coach (074).
  if v_uid is null or not exists (select 1 from public.hb_profiles where user_id = v_uid and role in ('admin', 'preparateur'))
     or not public.hb_wellness_staff_lit(coalesce(p_player_id, '')) then
    raise exception 'joueur_inconnu';
  end if;
  if not public.hb_lp_actif() then raise exception 'lampe_fermee'; end if;
  select voeux into v_voeux from public.hb_lampe where player_id = p_player_id and saison = v_saison;
  if p_voeu is null then
    update public.hb_lampe set realise = null, realise_at = now(), realise_by = v_uid, updated_at = now()
     where player_id = p_player_id and saison = v_saison and realise is not null;
    return null;
  end if;
  -- Un des vœux choisis par le jeune cette saison, rien d'autre.
  if v_voeux is null or not v_voeux @> jsonb_build_array(p_voeu) then raise exception 'voeu_inconnu'; end if;
  update public.hb_lampe set realise = p_voeu, realise_at = now(), realise_by = v_uid, updated_at = now()
   where player_id = p_player_id and saison = v_saison;
  return p_voeu;
end $$;

-- ---------- 3. Lecture : hb_lampe_moi et hb_lampe_groupe de 074, à l'identique sauf les lignes « -- 083 » ----------

create or replace function public.hb_lampe_moi() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_pid text := public.hb_player_self_id();
  v_auj date := public.hb_wl_auj();
  v_saison int := public.hb_lp_saison(v_auj);
  r public.hb_lampe;
begin
  select * into r from public.hb_lampe where player_id = v_pid and saison = v_saison;
  return jsonb_build_object(
    'actif', public.hb_lp_actif(),
    'demande', public.hb_lp_actif() and public.hb_wl_demande(v_pid),
    'saison', v_saison,
    'aujourdhui', to_char(v_auj, 'YYYY-MM-DD'),
    'reglage', public.hb_lp_reglage() - 'actif',
    'jours', public.hb_lp_bits(v_pid, public.hb_lp_debut(), v_auj),
    'coach', coalesce(r.coach, '{}'::jsonb),
    'voeux', coalesce(r.voeux, '[]'::jsonb),
    'realise', case when r.realise is not null and coalesce(r.voeux, '[]'::jsonb) ? r.realise then r.realise end); -- 083
end $$;

create or replace function public.hb_lampe_groupe(p_group_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_auj date := public.hb_wl_auj();
  v_saison int := public.hb_lp_saison(v_auj);
  v_debut date := public.hb_lp_debut();
  v_ids text[];
begin
  -- Droits et fiches : exactement ceux du tableau du wellness (073 : refus groupe_inconnu ; comptes = fiches du groupe qui ont
  -- un compte joueur, que le groupe compte et que ce compte lit).
  select coalesce(array_agg(x), '{}') into v_ids
    from jsonb_array_elements_text(public.hb_wellness_groupe(p_group_id, 1) -> 'comptes') x;
  return jsonb_build_object(
    'actif', public.hb_lp_actif(),
    'saison', v_saison,
    'aujourdhui', to_char(v_auj, 'YYYY-MM-DD'),
    'voeuRealise', true, -- 083
    'comptes', to_jsonb(v_ids),
    'joueurs', coalesce((select jsonb_object_agg(i, jsonb_strip_nulls(jsonb_build_object(
                 'jours', public.hb_lp_bits(i, v_debut, v_auj),
                 'coach', coalesce(l.coach, '{}'::jsonb),
                 'coachAt', public.hb_self_iso(l.coach_at),
                 'voeux', coalesce(l.voeux, '[]'::jsonb),
                 'realise', case when l.realise is not null and coalesce(l.voeux, '[]'::jsonb) ? l.realise then l.realise end, -- 083
                 'realiseAt', case when l.realise is not null and coalesce(l.voeux, '[]'::jsonb) ? l.realise then public.hb_self_iso(l.realise_at) end))) -- 083
                  from unnest(v_ids) i
                  left join public.hb_lampe l on l.player_id = i and l.saison = v_saison), '{}'::jsonb));
end $$;

-- ---------- 4. Droits des fonctions ----------

revoke all on function public.hb_lampe_realise(text, text) from public, anon;
grant execute on function public.hb_lampe_realise(text, text) to authenticated;
revoke all on function public.hb_lampe_moi() from public, anon;
grant execute on function public.hb_lampe_moi() to authenticated;
revoke all on function public.hb_lampe_groupe(text) from public, anon;
grant execute on function public.hb_lampe_groupe(text) to authenticated;

-- ---------- Vérification ----------
-- 3 colonnes, règle de forme, fonction de l'appli (compte connecté, pas anon), lectures qui rendent « realise » (texte des
-- fonctions), vœux réalisés posés (0 au départ).
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'hb_lampe'
          and column_name in ('realise', 'realise_at', 'realise_by')) as colonnes_sur_3,
       exists (select 1 from pg_constraint where conname = 'hb_lampe_realise_forme') as forme_ok,
       has_function_privilege('authenticated', 'public.hb_lampe_realise(text, text)', 'execute') as appli_ok,
       has_function_privilege('anon', 'public.hb_lampe_realise(text, text)', 'execute') as anon_peut_ecrire,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('hb_lampe_moi', 'hb_lampe_groupe')
          and prosrc like '%-- 083%') as lectures_sur_2,
       (select count(*) from public.hb_lampe where realise is not null) as voeux_realises;

-- ---------- RETOUR ARRIÈRE (à lancer seulement pour annuler ce script) ----------
-- D'ABORD relancer, depuis 074_lampe.sql, hb_lampe_moi et hb_lampe_groupe (sections 5 et 6 de 074 : sans les lignes « -- 083 »),
-- sinon elles liraient des colonnes absentes ; PUIS les lignes ci-dessous (les vœux réalisés partent avec les colonnes).
-- drop function if exists public.hb_lampe_realise(text, text);
-- alter table public.hb_lampe drop constraint if exists hb_lampe_realise_forme;
-- alter table public.hb_lampe drop column if exists realise_by;
-- alter table public.hb_lampe drop column if exists realise_at;
-- alter table public.hb_lampe drop column if exists realise;
