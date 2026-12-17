-- Nextar : COMPTE NEXTAR UNIQUE (11/12) — effacer le compte Google / Apple créé par erreur, pour le relier à l'ancien.
-- Le compte Nextar a plusieurs façons de se connecter, reliées (Google, Apple, code par e-mail, mot de passe des anciens
-- comptes ; module partage/compte-nextar). Quand une personne entre pour la première fois avec Google ou Apple (adresse
-- masquée par Apple, ou adresse jamais vue), le serveur des comptes crée aussitôt un compte (si les inscriptions sont
-- ouvertes). L'appli demande alors « Tu as déjà un compte Nextar ? ». Si oui, ce compte tout neuf doit disparaître pour que
-- Google / Apple puisse être relié à l'ancien compte : jamais deux comptes pour la même personne par accident.
--
-- hb_abandonner_compte_neuf() efface le compte CONNECTÉ, et seulement s'il est vraiment neuf :
--   - créé il y a moins de 15 minutes ;
--   - une seule façon de se connecter, Google ou Apple (jamais un compte à e-mail ni à mot de passe) ;
--   - aucun rôle donné par un club, aucune fiche de joueur reliée.
-- Rend true quand le compte est effacé (ses sessions et son profil partent avec lui) ; sinon erreur « compte_pas_neuf ».
-- Un compte sans rôle ne voit ni n'écrit aucune donnée (029) : rien d'autre n'est perdu.
--
-- À exécuter APRÈS 085_taches_nextar.sql. Rejouable (create or replace). ADDITIF : une fonction, aucune table, aucune donnée.
-- Inutile tant que les inscriptions restent fermées (DISABLE_SIGNUP=true : Google / Apple inconnus sont refusés par le
-- serveur, rien n'est créé), mais sans effet de bord : on peut la poser avant.

create or replace function public.hb_abandonner_compte_neuf() returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_cree timestamptz;
  v_ids int;
  v_fournisseur text;
begin
  if v_uid is null then
    raise exception 'compte_inconnu' using errcode = '42501';
  end if;
  select created_at into v_cree from auth.users where id = v_uid for update;
  if v_cree is null then
    raise exception 'compte_inconnu' using errcode = '42501';
  end if;
  select count(*), min(provider) into v_ids, v_fournisseur from auth.identities where user_id = v_uid;
  if v_cree < now() - interval '15 minutes'
     or v_ids <> 1
     or v_fournisseur not in ('google', 'apple')
     or exists (select 1 from public.hb_profiles where user_id = v_uid and (role is not null or player_id is not null)) then
    raise exception 'compte_pas_neuf' using errcode = 'P0001';
  end if;
  delete from auth.users where id = v_uid;
  return true;
end $$;

revoke all on function public.hb_abandonner_compte_neuf() from public, anon;
grant execute on function public.hb_abandonner_compte_neuf() to authenticated;

-- Vérification : la fonction existe, appelable par un compte connecté seulement (attendu : t f).
select has_function_privilege('authenticated', 'public.hb_abandonner_compte_neuf()', 'execute') as compte_connecte,
       has_function_privilege('anon', 'public.hb_abandonner_compte_neuf()', 'execute') as anonyme;
