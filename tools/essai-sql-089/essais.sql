-- Essais de supabase/089_acces_equipes.sql (lancer.sh), sur le jeu FICTIF de jeu.sql, APRÈS 089. Toute erreur arrête.
\set ON_ERROR_STOP 1

-- ---------- Clé d'équipe ----------
select essai.attendu('clé : saison retirée', public.hb_equipe_cle('N1 Club Fictif 2026-2027'), 'n1 club fictif');
select essai.attendu('clé : saison suivante, même équipe', public.hb_equipe_cle('N1  Club Fictif 2027-2028'), 'n1 club fictif');
select essai.attendu('clé : « (saison 2026/27) »', public.hb_equipe_cle('N1 Club Fictif (saison 2026/27)'), 'n1 club fictif');
select essai.attendu('clé : accents gardés, minuscules', public.hb_equipe_cle('U15 Élite Club 2026-2027'), 'u15 élite club');
select essai.attendu('clé : une année seule reste', public.hb_equipe_cle('Sélection Sud, Tournoi 2026'), 'sélection sud, tournoi 2026');
select essai.attendu('clé : nom vide', coalesce(public.hb_equipe_cle('  2026-2027 '), 'null'), 'null');

-- ---------- Compte limité à la N1 : ce qu'il lit ----------
select essai.attendu('limité : joueurs = la N1 (d compris) et les adversaires des matchs de N1',
  essai.ids('limite', 'players'), 'j-d,j-n1,j-n2,j-n3,j-o1,j-o2');
select essai.attendu('limité : aucun joueur U18 seul, ni l''adversaire des U18, ni x',
  essai.vu('limite', $q$select count(*)::text from public.hb_players where id in ('j-u1', 'j-u2', 'j-u3', 'j-p1', 'j-x')$q$), '0');
select essai.attendu('limité : événements = le match de N1 seulement (ni match U18, ni entraînement U18, ni événement sans organisateur)',
  essai.ids('limite', 'events'), 'e-n1');
select essai.attendu('limité : avis = celui du match de N1 (pas ceux des U18, pas l''avis spontané)',
  essai.ids('limite', 'evaluations'), 'av-d-n1');
select essai.attendu('limité : mesures de ses joueurs (adversaire compris), pas celles d''un U18', essai.ids('limite', 'measurements'), 'm-d,m-o1');
select essai.attendu('limité : « vu » de ses joueurs', essai.ids('limite', 'seen'), 's-n2');
select essai.attendu('limité : vidéos du match de N1 et de ses joueurs', essai.ids('limite', 'videos'), 'v-e-n1,v-j-n1');
select essai.attendu('limité : groupes = celui de sa N1 (ni U18, ni saison archivée, ni faux, ni privé)', essai.ids('limite', 'groups'), 'g-n1');
select essai.attendu('limité : périmètre lu par l''appli',
  essai.vu('limite', $q$select (public.hb_my_perimeter() - 'portee')::text$q$),
  '{"all": false, "clubs": [], "depts": [], "limite": true, "equipes": ["n1 club fictif"]}');
select essai.attendu('limité : empreinte de ce qu''il voit (portee) présente',
  essai.vu('limite', $q$select (length(public.hb_my_perimeter() ->> 'portee') = 32)::text$q$), 'true');
select essai.attendu('limité : canaux du direct sans le club',
  essai.vu('limite', $q$select array_to_string(public.hb_mes_canaux(), ',')$q$), 'hb:commun,hb:compte:00000000-0000-0000-0000-0000000000e1,hb:staff');
select essai.attendu('limité : lecture par périmètre (058) = la lecture directe',
  essai.vu('limite', $q$select string_agg(id, ',' order by id) from public.hb_lire_perimetre('players', null, 1000)$q$), 'j-d,j-n1,j-n2,j-n3,j-o1,j-o2');
select essai.attendu('limité : lecture par périmètre des avis',
  essai.vu('limite', $q$select string_agg(id, ',' order by id) from public.hb_lire_perimetre('evaluations', null, 1000)$q$), 'av-d-n1');

select essai.attendu('limité : filet (059) : ses joueurs comptés, sans erreur',
  essai.vu('limite', $q$select public.hb_filet('{"players": "1970-01-01T00:00:00Z"}'::jsonb) -> 'players' ->> 'n'$q$), '6');
select essai.attendu('limité : registre (061) : répond, canaux sans le club',
  essai.vu('limite', $q$select (public.hb_registre_depuis(null, null, null) -> 'canaux')::text$q$), '["hb:commun", "hb:compte:00000000-0000-0000-0000-0000000000e1", "hb:staff"]');

-- ---------- Écritures du compte limité ----------
select essai.attendu('limité : avis sur un joueur de N1, au match de N1 : accepté',
  essai.vu('limite', $q$select public.hb_upsert('evaluations', '[{"id":"av-n1-limite","data":{"id":"av-n1-limite","playerId":"j-n1","eventId":"e-n1","observer":"Entraineur Nationale","observerId":"00000000-0000-0000-0000-0000000000e1","date":"2026-10-03","scores":{},"updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '[]');
select essai.attendu('limité : avis sur un U18 : refusé',
  essai.vu('limite', $q$select public.hb_upsert('evaluations', '[{"id":"av-u1-limite","data":{"id":"av-u1-limite","playerId":"j-u1","observer":"Entraineur Nationale","observerId":"00000000-0000-0000-0000-0000000000e1","date":"2026-10-04","scores":{},"updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '["av-u1-limite"]');
select essai.attendu('limité : son avis spontané sur d (hors match) : accepté, et il le lit',
  essai.vu('limite', $q$select public.hb_upsert('evaluations', '[{"id":"av-d-limite","data":{"id":"av-d-limite","playerId":"j-d","contextType":"club","observer":"Entraineur Nationale","observerId":"00000000-0000-0000-0000-0000000000e1","date":"2026-10-07","scores":{},"updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '[]');
select essai.attendu('limité : il lit ses avis et celui du match de N1', essai.ids('limite', 'evaluations'), 'av-d-limite,av-d-n1,av-n1-limite');
select essai.attendu('administrateur : lit les avis du compte limité (proposition 2)',
  essai.vu('admin', $q$select string_agg(id, ',' order by id) from public.hb_evaluations where id like '%limite'$q$), 'av-d-limite,av-n1-limite');
select essai.attendu('encadrant « tout le club » : les lit aussi (joueurs de son club)',
  essai.vu('tout', $q$select string_agg(id, ',' order by id) from public.hb_evaluations where id like '%limite'$q$), 'av-d-limite,av-n1-limite');
select essai.attendu('limité : mesure sur un adversaire de son match : acceptée',
  essai.vu('limite', $q$select public.hb_upsert('measurements', '[{"id":"m-o2","data":{"id":"m-o2","playerId":"j-o2","criterionId":"taille","value":188,"date":"2026-10-03","updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '[]');
select essai.attendu('limité : modifier la fiche d''un U18 : refusé',
  essai.vu('limite', $q$select public.hb_upsert('players', '[{"id":"j-u2","data":{"id":"j-u2","firstName":"Foxtrot","lastName":"Changé","clubCode":"6383999","updatedAt":99},"updated_at_client":99,"deleted":false}]')::text$q$), '["j-u2"]');
select essai.attendu('limité : modifier la fiche d''un joueur de N1 : acceptée',
  essai.vu('limite', $q$select public.hb_upsert('players', '[{"id":"j-n3","data":{"id":"j-n3","firstName":"Charlie","lastName":"Fictif","clubCode":"6383999","sex":"M","position":"PIV","updatedAt":99},"updated_at_client":99,"deleted":false}]')::text$q$), '[]');
select essai.attendu('limité : créer une fiche (elle reste la sienne) : acceptée',
  essai.vu('limite', $q$select public.hb_upsert('players', '[{"id":"j-neuf","data":{"id":"j-neuf","firstName":"Lima","lastName":"Fictif","clubCode":"6383999","updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '[]');
select essai.attendu('… et il la voit', essai.vu('limite', $q$select count(*)::text from public.hb_players where id = 'j-neuf'$q$), '1');
select essai.attendu('limité : créer une fiche dans un autre club (hors de ses équipes) : refusée',
  essai.vu('limite', $q$select public.hb_upsert('players', '[{"id":"j-ailleurs","data":{"id":"j-ailleurs","firstName":"Oscar","lastName":"Fictif","clubCode":"6306001","updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '["j-ailleurs"]');
select essai.attendu('limité : créer une fiche dans un autre département, sans club : refusée',
  essai.vu('limite', $q$select public.hb_upsert('players', '[{"id":"j-ailleurs2","data":{"id":"j-ailleurs2","firstName":"Papa","lastName":"Fictif","department":"13","updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '["j-ailleurs2"]');

-- ---------- Il n'élargit jamais ce qu'il voit par ses propres écritures (B1) ----------
select essai.attendu('limité : il crée un « match » avec un joueur de N1 et des U18 / un adversaire : accepté',
  essai.vu('limite', $q$select public.hb_upsert('events', '[{"id":"e-lim","data":{"id":"e-lim","name":"Match inventé","type":"match","date":"2026-10-10","playerIds":["j-n1","j-u1","j-u2","j-p1"],"updatedAt":5},"updated_at_client":5,"deleted":false}]')::text$q$), '[]');
select essai.attendu('… il voit son événement, mais aucun des joueurs U18 ou adversaires qu''il y a mis',
  essai.vu('limite', $q$select (select count(*) from public.hb_events where id = 'e-lim') || ' ' || (select count(*) from public.hb_players where id in ('j-u1', 'j-u2', 'j-p1'))$q$), '1 0');
select essai.attendu('… et ses joueurs restent ceux d''avant', essai.ids('limite', 'players'), 'j-d,j-n1,j-n2,j-n3,j-neuf,j-o1,j-o2');
delete from public.hb_events where id = 'e-lim'; -- essai fini : ligne retirée (les essais suivants comptent les événements)
-- Participant du groupe de la N1 (désigné par l'administrateur) : il y ajoute un U18.
update public.hb_groups set data = data || jsonb_build_object('editors', jsonb_build_array(essai.uid('limite'))) where id = 'g-n1';
select essai.attendu('limité, participant du groupe N1 : il y ajoute un U18 : accepté',
  essai.vu('limite', $q$select public.hb_upsert('groups', jsonb_build_array(jsonb_build_object('id', 'g-n1', 'data',
     (select data from public.hb_groups where id = 'g-n1') || '{"playerIds": ["j-n1", "j-n2", "j-n3", "j-d", "j-u3"], "updatedAt": 60}'::jsonb,
     'updated_at_client', 60, 'deleted', false)))::text$q$), '[]');
select essai.attendu('… le serveur note qu''il l''a ajouté', (select data -> 'addedBy' ->> 'j-u3' from public.hb_groups where id = 'g-n1'), essai.uid('limite'));
select essai.attendu('… et il ne le voit pas (ses ajouts ne comptent pas)', essai.vu('limite', $q$select count(*)::text from public.hb_players where id = 'j-u3'$q$), '0');
select essai.attendu('… ses joueurs restent ceux d''avant', essai.ids('limite', 'players'), 'j-d,j-n1,j-n2,j-n3,j-neuf,j-o1,j-o2');
update public.hb_groups set data = (data - 'editors') || '{"playerIds": ["j-n1", "j-n2", "j-n3", "j-d"]}'::jsonb
         || jsonb_build_object('addedBy', (data -> 'addedBy') - 'j-u3') where id = 'g-n1';

-- ---------- Seuls les matchs ouvrent l'adversaire (C1, choix « ses joueurs N1 seuls ») ----------
select essai.ligne('admin', 'events', 'e-stage', '{"name":"Stage de comité","type":"stage","date":"2026-10-12","playerIds":["j-n1","j-x","j-p1"]}');
select essai.ligne('admin', 'events', 'e-tournoi', '{"name":"Tournoi fictif","type":"tournoi","date":"2026-10-13","playerIds":["j-n2","j-x","j-p1"]}');
select essai.ligne('admin', 'events', 'e-sans-type', '{"name":"Sans type","date":"2026-10-14","playerIds":["j-n3","j-x","j-p1"]}');
select essai.ligne('admin', 'measurements', 'm-x', '{"playerId":"j-x","criterionId":"taille","value":181,"date":"2026-10-12"}');
select essai.ligne('admin', 'measurements', 'm-p1', '{"playerId":"j-p1","criterionId":"taille","value":179,"date":"2026-10-12"}');
select essai.ligne('admin', 'videos', 'v-j-x', '{"targetKind":"player","targetId":"j-x","url":"https://video.exemple.test/x"}');
select essai.ligne('admin', 'videos', 'v-e-stage', '{"targetKind":"event","targetId":"e-stage","url":"https://video.exemple.test/stage"}');
select essai.ligne('tout', 'evaluations', 'av-n1-stage', '{"playerId":"j-n1","eventId":"e-stage","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-12","scores":{}}');
select essai.ligne('tout', 'evaluations', 'av-x-stage', '{"playerId":"j-x","eventId":"e-stage","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-12","scores":{}}');
select essai.attendu('stage de comité (n1, x, p1) : il voit n1, ni x ni p1 ; tournoi et événement sans type : pareil',
  essai.ids('limite', 'players'), 'j-d,j-n1,j-n2,j-n3,j-neuf,j-o1,j-o2');
select essai.attendu('… ni leurs mesures, ni la vidéo de x',
  essai.vu('limite', $q$select (select count(*) from public.hb_measurements where id in ('m-x', 'm-p1')) || ' ' || (select count(*) from public.hb_videos where id = 'v-j-x')$q$), '0 0');
select essai.attendu('… le stage, le tournoi et l''événement sans type restent à son équipe (visibles), avec la vidéo du stage',
  essai.vu('limite', $q$select (select string_agg(id, ',' order by id) from public.hb_events where id in ('e-stage', 'e-tournoi', 'e-sans-type')) || ' ' || (select count(*) from public.hb_videos where id = 'v-e-stage')$q$),
  'e-sans-type,e-stage,e-tournoi 1');
select essai.attendu('… avis du stage : celui sur n1, pas celui sur x',
  essai.vu('limite', $q$select string_agg(id, ',' order by id) from public.hb_evaluations where id in ('av-n1-stage', 'av-x-stage')$q$), 'av-n1-stage');
select essai.attendu('… le match de N1 ouvre toujours ses adversaires (o1, o2)',
  essai.vu('limite', $q$select string_agg(id, ',' order by id) from public.hb_players where id in ('j-o1', 'j-o2')$q$), 'j-o1,j-o2');
delete from public.hb_evaluations where id in ('av-n1-stage', 'av-x-stage');
delete from public.hb_videos where id in ('v-j-x', 'v-e-stage');
delete from public.hb_measurements where id in ('m-x', 'm-p1');
delete from public.hb_events where id in ('e-stage', 'e-tournoi', 'e-sans-type');

-- ---------- Valeur mal formée sur un groupe (C2) ----------
-- (posé sans les déclencheurs : le journal hb_log refuse déjà cette valeur à l'écriture ; on vérifie le calcul quand même)
set session_replication_role = replica;
update public.hb_groups set data = data || '{"archived": "oui", "private": "oui", "team": "oui"}' where id = 'g-faux';
set session_replication_role = origin;
select essai.attendu('« archived »/« private » mal formés sur le groupe d''un encadrant : le compte limité lit sans erreur',
  essai.ids('limite', 'players'), 'j-d,j-n1,j-n2,j-n3,j-neuf,j-o1,j-o2');
set session_replication_role = replica;
update public.hb_groups set data = data - 'archived' - 'private' - 'team' where id = 'g-faux';
set session_replication_role = origin;

-- ---------- Avis « hors liste » sur un match de N1, pour un joueur absent de la feuille ----------
select essai.ligne('tout', 'evaluations', 'av-u2-hors-liste', '{"playerId":"j-u2","eventId":"e-n1","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-03","scores":{}}');
select essai.attendu('avis hors liste (U18 absent de la feuille) au match de N1 : caché au compte limité',
  essai.vu('limite', $q$select count(*)::text from public.hb_evaluations where id = 'av-u2-hors-liste'$q$), '0');
select essai.attendu('… lu par l''encadrant « tout le club »',
  essai.vu('tout', $q$select count(*)::text from public.hb_evaluations where id = 'av-u2-hors-liste'$q$), '1');

-- ---------- Comptes « tout le club » et administrateur : rien de caché ----------
select essai.attendu('tout le club : tous les joueurs du club (pas les adversaires d''autres clubs)',
  essai.ids('tout', 'players'), 'j-d,j-n1,j-n2,j-n3,j-neuf,j-u1,j-u2,j-u3,j-x');
select essai.attendu('tout le club : tous les événements', essai.ids('tout', 'events'), 'e-entr,e-n1,e-u18,e-vide');
select essai.attendu('administrateur : tout', essai.vu('admin', 'select count(*)::text from public.hb_players'), '12');
select essai.attendu('tout le club : périmètre sans équipes (réponse d''avant)',
  essai.vu('tout', 'select public.hb_my_perimeter()::text'), '{"all": false, "clubs": ["6383999"], "depts": []}');

-- ---------- Équipes vides : rien ----------
select essai.attendu('équipes vides : aucun joueur, aucun événement',
  essai.vu('vide', 'select (select count(*) from public.hb_players) || '' '' || (select count(*) from public.hb_events)'), '0 0');

-- ---------- Un joueur entre dans la N1, nouvelle saison ----------
select essai.ligne('admin', 'players', 'j-n4', '{"firstName":"Mike","lastName":"Fictif","clubCode":"6383999"}');
select essai.attendu('avant : n4 invisible', essai.vu('limite', $q$select count(*)::text from public.hb_players where id = 'j-n4'$q$), '0');
select essai.vu('limite', $q$select public.hb_my_perimeter() ->> 'portee'$q$) as portee_avant \gset
update public.hb_groups set data = data || '{"archived": true}' where id = 'g-n1';
select essai.ligne('admin', 'groups', 'g-n1-2027', '{"name":"N1 Club Fictif 2027-2028","playerIds":["j-n1","j-n4"]}');
select essai.attendu('nouvelle saison : l''accès suit la N1 2027-2028 (n4 visible)', essai.vu('limite', $q$select count(*)::text from public.hb_players where id = 'j-n4'$q$), '1');
select essai.attendu('nouvelle saison : groupe de la nouvelle saison, plus l''ancien (archivé)', essai.ids('limite', 'groups'), 'g-n1-2027');
select essai.attendu('nouvelle saison : l''empreinte (portee) a changé : l''appareil relit',
  (essai.vu('limite', $q$select public.hb_my_perimeter() ->> 'portee'$q$) <> :'portee_avant')::text, 'true');
select essai.attendu('nouvelle saison : d, sorti de la N1, n''est plus vu que par le match de N1 qu''il a joué',
  essai.vu('limite', $q$select count(*)::text from public.hb_players where id = 'j-d'$q$), '1');
update public.hb_groups set data = data - 'archived' where id = 'g-n1';

-- ---------- Accepter une demande avec des équipes (087 + 089) ----------
insert into public.hb_demandes_acces (id, sub, email, nom) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'nouveau@exemple.test', 'Nouvel Entraineur'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'club@exemple.test', 'Encadrant Neuf');
select essai.attendu('accepter avec « N1 Club Fictif » (sans unité choisie : l''unité racine)',
  essai.vu('admin', $q$select (public.hb_accepter_demande('20000000-0000-4000-8000-000000000001', 'preparateur', '{}', '{}', null, array['N1 Club Fictif', ' N1 Club Fictif ']) ->> 'deja')$q$), 'false');
select essai.attendu('… l''affectation porte les équipes dès sa création',
  (select a.data ->> 'unitId' || ' ' || (a.data -> 'equipes')::text from public.hb_assignments a
     join public.hb_profiles p on p.user_id::text = a.data ->> 'userId' where p.email = 'nouveau@exemple.test'), 'unite-club ["N1 Club Fictif"]');
select essai.attendu('… et le nouveau compte ne voit que la N1',
  essai.vu((select user_id::text from public.hb_profiles where email = 'nouveau@exemple.test'), 'select string_agg(id, '','' order by id) from public.hb_players'),
  'j-d,j-n1,j-n2,j-n3,j-n4,j-o1,j-o2');
select essai.attendu('accepter sans équipes (appel d''avant, 4 paramètres) : tout le club',
  essai.vu('admin', $q$select (public.hb_accepter_demande('20000000-0000-4000-8000-000000000002', 'observateur', array['unite-club'], '{}') ->> 'deja')$q$), 'false');
select essai.attendu('… affectation sans équipes',
  (select coalesce(a.data ->> 'equipes', 'aucune') from public.hb_assignments a
     join public.hb_profiles p on p.user_id::text = a.data ->> 'userId' where p.email = 'club@exemple.test'), 'aucune');
insert into public.hb_demandes_acces (id, sub, email, nom) values
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'tout@exemple.test', 'Encadrant Club');
select essai.attendu('accepter avec des équipes la demande d''un compte qui existe déjà : refusé (jamais « tout le club » en silence)',
  left(essai.vu('admin', $q$select public.hb_accepter_demande('20000000-0000-4000-8000-000000000003', 'preparateur', '{}', '{}', null, array['N1 Club Fictif'])::text$q$), 9), 'ERR P0001');
select essai.attendu('… la demande reste à traiter, ses affectations ne changent pas',
  (select statut from public.hb_demandes_acces where id = '20000000-0000-4000-8000-000000000003') || ' '
  || (select count(*) from public.hb_assignments where data ->> 'userId' = essai.uid('tout') and public.hb_affectation_equipes(data)), 'en_attente 0');
select essai.attendu('accepter avec une liste d''équipes vide : refusé',
  left(essai.vu('admin', $q$select public.hb_accepter_demande(gen_random_uuid(), 'preparateur', '{}', '{}', null, array[]::text[])::text$q$), 9), 'ERR P0001');

-- ---------- Réglage changé depuis Réglages → Utilisateurs : retour à « tout le club » ----------
select essai.attendu('« Tout le club » (équipes retirées par l''administrateur) : il revoit tout le club',
  essai.vu('admin', $q$select public.hb_upsert('assignments', jsonb_build_array(jsonb_build_object('id', 'aff-limite', 'data',
     (select data - 'equipes' || '{"updatedAt": 50}' from public.hb_assignments where id = 'aff-limite'), 'updated_at_client', 50, 'deleted', false)))::text$q$)
  || ' ' || essai.vu('limite', 'select count(*)::text from public.hb_players'), '[] 10');

-- ---------- Droits ----------
select essai.attendu('l''appli ne calcule pas la portée d''un autre compte',
  left(essai.vu('tout', $q$select public.hb_equipes_portee('00000000-0000-0000-0000-0000000000e1')::text$q$), 9), 'ERR 42501');
select essai.attendu('anonyme : rien', left(essai.vu(null, 'select public.hb_equipes_joueurs()::text'), 9), 'ERR 42501');
