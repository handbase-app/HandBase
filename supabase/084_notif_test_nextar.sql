-- HandBase / Nextar : TITRE DE LA NOTIFICATION DE TEST (10/12) — « Nextar » au lieu de « HandBase ».
-- Réglages › Notifications › « M'envoyer une notification de test » affichait encore l'ancien nom de l'appli. Le titre de
-- secours du service worker (public/push-sw.js) dit déjà « Nextar » ; aucune autre fonction de la base n'écrit « HandBase ».
-- À exécuter APRÈS 026_notifications.sql. Peut être relancé sans risque (create or replace : mêmes droits, même signature).
-- ADDITIF : une seule fonction redéfinie, corps identique à 026 sauf le titre. Ni table, ni colonne, ni règle, ni donnée.

create or replace function public.hb_notif_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.hb_push_subs where user_id = auth.uid()) then
    raise exception 'Aucun téléphone abonné pour ce compte';
  end if;
  insert into public.hb_notifications (user_id, kind, group_key, title, body, url)
  values (auth.uid(), 'test', 'test', 'Nextar', 'Les notifications fonctionnent sur ce téléphone.', '/');
end $$;

revoke all on function public.hb_notif_test() from public, anon;

-- Vérification (attendu : t t f) : le titre est « Nextar », un compte connecté peut appeler la fonction, un visiteur non.
select position('''Nextar''' in prosrc) > 0 and position('HandBase' in prosrc) = 0,
       has_function_privilege('authenticated', 'public.hb_notif_test()', 'execute'),
       has_function_privilege('anon', 'public.hb_notif_test()', 'execute')
from pg_proc where oid = 'public.hb_notif_test()'::regprocedure;
