-- =====================================================================================================================
-- 088 — PREUVE DE LA BOÎTE MAIL pour entrer dans la vraie base hand avec son compte Nextar (18/12, Geoffroy : « Oui,
-- ajuste »). À poser sur la base qui porte le SERVEUR DES COMPTES Nextar (pile hand-démo) ; sans effet ailleurs.
--
-- Pourquoi : sur hand-démo, un administrateur peut créer un compte avec n'importe quelle adresse (hb_create_member, adresse
-- « confirmée » d'office). L'adresse d'un compte Nextar ne prouve donc rien. La vraie base hand (fonction « compte-nextar »)
-- ne rattache un compte Nextar à un membre, et n'accepte une demande d'accès, que si la connexion EN COURS a prouvé la
-- boîte mail : Google (identité google à la même adresse, vérifiée par Google) ou code reçu par e-mail (otp / magiclink).
-- Jamais un simple mot de passe.
--
-- Ce que dit GoTrue (v2.197.0, lu dans son code) : le jeton rendu à l'appli par /oauth/token appartient à une session
-- NOUVELLE, ouverte à l'échange du code (sessions.oauth_client_id = l'appli), dont la seule méthode (amr) est
-- « oauth_provider/authorization_code » : ni le jeton ni GET /user ne disent comment la personne s'est connectée à la porte.
-- Cette méthode est dans auth.mfa_amr_claims, sur la session de l'appli Nextar (sessions sans oauth_client_id).
--
-- hb_compte_preuve() — appelée AVEC le jeton du compte Nextar (rôle authenticated ; la fonction compte-nextar de la base
-- hand la joint par le réseau interne de la VM). Renvoie { sub, preuve } :
--   - session du jeton : celle de auth.jwt()->>'session_id', de ce compte, ouverte pour une appli (oauth_client_id non
--     vide), pas expirée ; sinon preuve « aucune » ; son heure d'ouverture T = l'échange du code ;
--   - connexion à la porte : la DERNIÈRE connexion à l'appli Nextar (méthode de auth.mfa_amr_claims la plus récente, sur
--     une session sans oauth_client_id pas expirée) faite AVANT T ; une connexion plus récente, même sur un autre appareil,
--     décide (un mot de passe tapé juste avant la porte n'est pas couvert par un vieux Google) ;
--   - preuve : « code » (otp, magiclink) ; « google » (méthode oauth ET identité google dont l'adresse, vérifiée par Google,
--     est celle du compte) ; « mot_de_passe » ; « autre » (oauth sans identité google à cette adresse, etc.) ; « aucune ».
-- Rien n'est écrit. Ni adresse ni nom dans la réponse.
-- =====================================================================================================================

create or replace function public.hb_compte_preuve()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid;
  v_t timestamptz;
  v_methode text;
  v_email text;
begin
  if v_uid is null then
    return jsonb_build_object('preuve', 'aucune');
  end if;
  begin
    v_sid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when others then
    v_sid := null;
  end;
  select s.created_at into v_t
    from auth.sessions s
   where s.id = v_sid and s.user_id = v_uid and s.oauth_client_id is not null
     and (s.not_after is null or s.not_after > now());
  if v_t is null then
    return jsonb_build_object('sub', v_uid, 'preuve', 'aucune');
  end if;
  select c.authentication_method into v_methode
    from auth.mfa_amr_claims c
    join auth.sessions s on s.id = c.session_id
   where s.user_id = v_uid and s.oauth_client_id is null
     and (s.not_after is null or s.not_after > now())
     and c.updated_at <= v_t
   order by c.updated_at desc
   limit 1;
  if v_methode in ('otp', 'magiclink') then
    return jsonb_build_object('sub', v_uid, 'preuve', 'code');
  elsif v_methode = 'oauth' then
    select lower(u.email) into v_email from auth.users u where u.id = v_uid;
    if v_email is not null and exists (
      select 1 from auth.identities i
       where i.user_id = v_uid and i.provider = 'google'
         and lower(i.identity_data ->> 'email') = v_email
         and coalesce(i.identity_data ->> 'email_verified', '') = 'true'
    ) then
      return jsonb_build_object('sub', v_uid, 'preuve', 'google');
    end if;
    return jsonb_build_object('sub', v_uid, 'preuve', 'autre');
  elsif v_methode = 'password' then
    return jsonb_build_object('sub', v_uid, 'preuve', 'mot_de_passe');
  elsif v_methode is null then
    return jsonb_build_object('sub', v_uid, 'preuve', 'aucune');
  end if;
  return jsonb_build_object('sub', v_uid, 'preuve', 'autre');
end $$;

revoke all on function public.hb_compte_preuve() from public, anon;
grant execute on function public.hb_compte_preuve() to authenticated;

-- ---------- Vérification (lecture seule) : fonction présente, appelable par authenticated, pas par anon ----------
select to_regprocedure('public.hb_compte_preuve()') is not null as fonction,
       has_function_privilege('authenticated', 'public.hb_compte_preuve()', 'execute') as authentifie,
       not has_function_privilege('anon', 'public.hb_compte_preuve()', 'execute') as anonyme_refuse;

-- ---------- RETOUR ARRIÈRE ----------
-- drop function if exists public.hb_compte_preuve();
