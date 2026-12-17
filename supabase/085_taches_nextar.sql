-- Nextar : NOMS DES TÂCHES PLANIFIÉES (10/12) — « handbase-<x> » devient « nextar-<x> ».
-- Base hand : connexions, expiration, notify, propositions, purge, rapports, registre, veille, wellness-alertes (9).
-- Base volley : connexions, expiration, purge, registre, veille, wellness-alertes (6). Même fichier pour les deux.
-- Seul le NOM change : même numéro de tâche (jobid), même horaire, même commande, même état (active), même historique
-- (cron.job_run_details suit le numéro). pg_cron relit ses tâches tout seul (déclencheur cron_job_cache_invalidate).
-- Peut être relancé sans risque : ne fait rien s'il ne reste aucune tâche « handbase-* ». Si une tâche « nextar-<x> » existe
-- déjà (ancien script relancé après sa mise à jour), c'est elle qui reste : l'ancienne « handbase-<x> » est retirée.
-- Ni table, ni fonction, ni règle, ni donnée.
-- À passer en rôle postgres (propriétaire des tâches) : demenagement/outils/appliquer-sql.sh <hand|volley> <ce fichier>.

-- 1. Doublons éventuels : la tâche « nextar-<x> » est gardée, l'ancienne retirée.
select cron.unschedule(a.jobid)
  from cron.job a
  join cron.job b on b.jobname = 'nextar-' || substr(a.jobname, length('handbase-') + 1) and b.username = a.username
 where a.jobname like 'handbase-%';

-- 2. Les autres : nouveau nom, rien d'autre ne bouge.
update cron.job
   set jobname = 'nextar-' || substr(jobname, length('handbase-') + 1)
 where jobname like 'handbase-%';

-- Vérification (attendu : 0, puis 9 sur la base hand ou 6 sur la base volley, puis t) : plus aucune tâche « handbase-* »,
-- les tâches « nextar-* », toutes actives.
select count(*) filter (where jobname like 'handbase-%') as anciennes,
       count(*) filter (where jobname like 'nextar-%') as nextar,
       bool_and(active) filter (where jobname like 'nextar-%') as toutes_actives
  from cron.job;
