-- Essais de supabase/083_voeu_realise.sql (lancer.sh), passés APRÈS les essais de 074 (tools/essai-sql-074/essais.sql : mêmes
-- comptes, fiches et groupes FICTIFS, fonctions essai.vu / essai.comme / essai.attendu). Toute erreur arrête. Un jeune fictif
-- de plus (j-7, groupe g1 ; j-8 aussi, sans vœux) ; vœu réalisé posé par le staff du groupe (créateur, participant), l'administrateur ; refusé aux
-- autres (autre coach, observateur, jeune, anon, fiche hors périmètre) ; seulement un des vœux choisis cette saison ; annulé
-- (null) ; lu par le jeune et par le tableau du staff ; masqué si le jeune change ses vœux, revenu s'il le reprend ; lampe
-- fermée ; jamais d'écriture directe ; suit la fiche fondue.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e7', 'jeune7@exemple.test'), ('00000000-0000-0000-0000-0000000000e8', 'jeune8@exemple.test') on conflict do nothing;
insert into public.hb_profiles (user_id, email, role, player_id) values ('00000000-0000-0000-0000-0000000000e7', 'jeune7@exemple.test', 'joueur', 'j-7'),
  ('00000000-0000-0000-0000-0000000000e8', 'jeune8@exemple.test', 'joueur', 'j-8')
  on conflict (user_id) do update set role = excluded.role, player_id = excluded.player_id;
insert into public.hb_players (id, data) values ('j-7', '{"id":"j-7","firstName":"Prénom","lastName":"Fictif Sept","clubCode":"6383015","sex":"F"}');
insert into public.hb_players (id, data) values ('j-8', '{"id":"j-8","firstName":"Prénom","lastName":"Fictif Huit","clubCode":"6383015","sex":"M"}');
update public.hb_groups set data = jsonb_set(data, '{playerIds}', '["j-1","j-2","j-3","j-7","j-8"]') where id = 'g1';
-- Réglage remis par défaut (les essais de 074 finissent avec un catalogue à eux).
update public.hb_config set data = '{"id":"lampe","key":"lampe","value":{"actif":true}}', deleted = false where id = 'lampe';

do $$
declare
  a1 text := '00000000-0000-0000-0000-0000000000a1';
  c1 text := '00000000-0000-0000-0000-0000000000c1';
  c2 text := '00000000-0000-0000-0000-0000000000c2';
  c3 text := '00000000-0000-0000-0000-0000000000c3';
  d2 text := '00000000-0000-0000-0000-0000000000d2';
  e7 text := '00000000-0000-0000-0000-0000000000e7';
  poser text := 'select coalesce(public.hb_lampe_realise(%L, %L), ''null'')';
  voeux text := 'select public.hb_lampe_voeux(%L::jsonb)::text';
  moi text := 'select coalesce(public.hb_lampe_moi() ->> ''realise'', ''null'')';
  groupe text := 'select coalesce(public.hb_lampe_groupe(''g1'') -> ''joueurs'' -> ''j-7'' ->> ''realise'', ''null'')';
begin
  perform essai.attendu('avant : aucun vœu réalisé (jeune)', essai.vu(e7, moi), 'null');
  perform essai.attendu('sans vœux choisis : refusé', essai.vu(c1, format(poser, 'j-7', 'ballon')), 'ERR P0001 voeu_inconnu');
  perform essai.attendu('sans ligne : annuler ne fait rien', essai.vu(c1, format(poser, 'j-7', null)), 'null');
  perform essai.attendu('le jeune choisit ses 3 vœux', essai.vu(e7, format(voeux, '["ballon","maillot","pro"]')), '["ballon", "maillot", "pro"]');
  perform essai.attendu('le tableau du staff : pas encore de vœu réalisé', essai.vu(c1, groupe), 'null');
  perform essai.attendu('… mais le drapeau « voeuRealise » dit que le serveur le sait poser', essai.vu(c1, 'select public.hb_lampe_groupe(''g1'') ->> ''voeuRealise'''), 'true');

  -- ---------- Qui le pose ----------
  perform essai.attendu('créateur du groupe : pose « maillot »', essai.vu(c1, format(poser, 'j-7', 'maillot')), 'maillot');
  perform essai.attendu('… quand et qui gardés', (select (realise_at is not null)::text || ' ' || (realise_by::text = c1)::text from public.hb_lampe where player_id = 'j-7'), 'true true');
  perform essai.attendu('… le jeune le lit', essai.vu(e7, moi), 'maillot');
  perform essai.attendu('… ses vœux restent les 3', essai.vu(e7, 'select (public.hb_lampe_moi() -> ''voeux'')::text'), '["ballon", "maillot", "pro"]');
  perform essai.attendu('… le tableau du staff aussi, avec sa date', essai.vu(c1, 'select (public.hb_lampe_groupe(''g1'') -> ''joueurs'' -> ''j-7'' ->> ''realise'') || '' '' || (public.hb_lampe_groupe(''g1'') -> ''joueurs'' -> ''j-7'' ? ''realiseAt'')::text'), 'maillot true');
  perform essai.attendu('… les autres fiches du tableau : rien', essai.vu(c1, 'select (public.hb_lampe_groupe(''g1'') -> ''joueurs'' -> ''j-8'' ? ''realise'')::text'), 'false');
  perform essai.attendu('participant du groupe : change pour « ballon »', essai.vu(c2, format(poser, 'j-7', 'ballon')), 'ballon');
  perform essai.attendu('administrateur : « pro »', essai.vu(a1, format(poser, 'j-7', 'pro')), 'pro');
  perform essai.attendu('vœu pas choisi par le jeune : refusé', essai.vu(c1, format(poser, 'j-7', 'centre')), 'ERR P0001 voeu_inconnu');
  perform essai.attendu('vœu inconnu : refusé', essai.vu(c1, format(poser, 'j-7', 'n''importe quoi')), 'ERR P0001 voeu_inconnu');
  perform essai.attendu('autre coach : refusé', essai.vu(c3, format(poser, 'j-7', 'ballon')), 'ERR P0001 joueur_inconnu');
  perform essai.attendu('observateur : refusé', essai.vu(d2, format(poser, 'j-7', 'ballon')), 'ERR P0001 joueur_inconnu');
  perform essai.attendu('le jeune lui-même : refusé', essai.vu(e7, format(poser, 'j-7', 'ballon')), 'ERR P0001 joueur_inconnu');
  perform essai.attendu('fiche hors périmètre du groupe : refusé', essai.vu(c1, format(poser, 'j-3', 'ballon')), 'ERR P0001 joueur_inconnu');
  perform essai.attendu('fiche inconnue : refusé', essai.vu(c1, format(poser, 'x-404', 'ballon')), 'ERR P0001 joueur_inconnu');
  perform essai.attendu('anon : refusé', essai.vu(null, format(poser, 'j-7', 'ballon')), 'ERR 42501 permission denied for function hb_lampe_realise');
  perform essai.attendu('pas d''écriture directe (jeune)', essai.vu(e7, $q$update public.hb_lampe set realise = 'ballon'$q$), 'ERR 42501 permission denied for table hb_lampe');
  perform essai.attendu('pas d''écriture directe (staff)', essai.vu(c1, $q$update public.hb_lampe set realise = 'ballon'$q$), 'ERR 42501 permission denied for table hb_lampe');
  perform essai.attendu('toujours « pro »', essai.vu(e7, moi), 'pro');

  -- ---------- Le jeune change ses vœux ----------
  perform essai.comme(e7, format(voeux, '["centre","ballon"]'));
  perform essai.attendu('« pro » n''est plus parmi ses vœux : plus montré (jeune)', essai.vu(e7, moi), 'null');
  perform essai.attendu('… ni au staff', essai.vu(c1, groupe), 'null');
  perform essai.comme(e7, format(voeux, '["pro","centre"]'));
  perform essai.attendu('il le reprend : revenu', essai.vu(e7, moi), 'pro');

  -- ---------- Annuler ----------
  perform essai.attendu('annuler (null)', essai.vu(c1, format(poser, 'j-7', null)), 'null');
  perform essai.attendu('… le jeune n''en a plus', essai.vu(e7, moi), 'null');
  perform essai.attendu('… le staff non plus', essai.vu(c1, groupe), 'null');
  perform essai.attendu('… ses vœux restent', essai.vu(e7, 'select (public.hb_lampe_moi() -> ''voeux'')::text'), '["pro", "centre"]');

  -- ---------- Lampe fermée ----------
  update public.hb_config set data = '{"id":"lampe","key":"lampe","value":{"actif":false}}' where id = 'lampe';
  perform essai.attendu('fermée : refusé', essai.vu(c1, format(poser, 'j-7', 'pro')), 'ERR P0001 lampe_fermee');
  update public.hb_config set data = '{"id":"lampe","key":"lampe","value":{"actif":true}}' where id = 'lampe';

  -- ---------- Les autres réponses de 074 n'ont pas bougé ----------
  perform essai.attendu('hb_lampe_moi : mêmes clés que 074, plus « realise »', essai.vu(e7, 'select string_agg(k, '','' order by k) from jsonb_object_keys(public.hb_lampe_moi()) k'),
    'actif,aujourdhui,coach,demande,jours,realise,reglage,saison,voeux');

  -- ---------- Fiche fondue : le vœu réalisé suit ----------
  perform essai.vu(c1, format(poser, 'j-7', 'centre'));
  perform essai.attendu('fusion j-7 → j-8 (administrateur)', essai.comme(a1, $q$select public.hb_merge_players('j-7', 'j-8')$q$), '1');
  perform essai.attendu('… la ligne suit la fiche gardée, avec son vœu réalisé', (select string_agg(player_id || ' ' || coalesce(realise, '-'), ',') from public.hb_lampe), 'j-8 centre');
end $$;
