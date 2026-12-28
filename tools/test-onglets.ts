// Test de l'onglet gardé d'un élément à l'autre (src/tabQuery.ts) : fiche d'un joueur (?onglet=…, ?fiche=… sous
// /bilan/joueurs où `onglet` est celui du bilan), onglet par défaut sans paramètre, onglet inconnu => défaut,
// autres paramètres (état de la liste d'origine) gardés ; « Ma page » du jeune (/moi?onglet=…).
//
//   npx jiti tools/test-onglets.ts
import assert from 'node:assert/strict'
import { avisViewOf, keepPlayerTab, matchsViewOf, withMatchsView, keepTab, ME_TABS, meTabOf, playerTabParam, PLAYER_TABS, radarViewOf, tabOf, withAvisView, withMeTab, withRadarView, withTab } from '../src/tabQuery'

// Lecture
assert.equal(tabOf('?onglet=croissance', PLAYER_TABS, 'profil'), 'croissance')
assert.equal(tabOf('', PLAYER_TABS, 'profil'), 'profil')
assert.equal(tabOf('?onglet=video', PLAYER_TABS, 'profil'), 'profil')
// Plus d'onglet « videos » (28/12) : playerTabOf ouvre « matchs » (tools/test-liste-matchs.ts)
assert.equal(tabOf('?onglet=videos', PLAYER_TABS, 'profil'), 'profil')
assert.equal(tabOf('?onglet=compte', PLAYER_TABS, 'profil'), 'compte')
assert.equal(tabOf('?onglet=wellness', PLAYER_TABS, 'profil'), 'wellness')
assert.equal(tabOf('?onglet=vus&fiche=tests', PLAYER_TABS, 'profil', 'fiche'), 'tests')

// Écriture : défaut et inconnu sans paramètre, les autres paramètres restent
assert.equal(withTab('', 'avis', PLAYER_TABS, 'profil'), '?onglet=avis')
assert.equal(withTab('?onglet=avis', 'profil', PLAYER_TABS, 'profil'), '')
assert.equal(withTab('', 'classement', PLAYER_TABS, 'profil'), '')
assert.equal(withTab('?r=abc', 'tests', PLAYER_TABS, 'profil'), '?r=abc&onglet=tests')
assert.equal(withTab('?onglet=vus&s=all', 'croissance', PLAYER_TABS, 'profil', 'fiche'), '?onglet=vus&s=all&fiche=croissance')

// D'un élément à l'autre (onglet absent chez l'autre type : retour à l'onglet par défaut)
assert.equal(keepTab('', '?onglet=video', ['joueurs', 'classement', 'video'], 'joueurs'), '?onglet=video')
assert.equal(keepTab('', '?onglet=croissance', ['joueurs', 'classement', 'video'], 'joueurs'), '')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=croissance'), '?onglet=croissance')
assert.equal(keepPlayerTab('', '/joueurs', ''), '')
assert.equal(keepPlayerTab('', '/evenements/e1/joueurs', '?onglet=tests'), '?onglet=tests')
// Bilan : l'onglet du bilan reste celui de la liste, celui de la fiche suit
assert.equal(playerTabParam('/bilan/joueurs'), 'fiche')
assert.equal(playerTabParam('/bilan/question/joueurs'), 'onglet')
assert.equal(keepPlayerTab('?onglet=licencies&s=all', '/bilan/joueurs', '?onglet=licencies&s=all&fiche=croissance'), '?onglet=licencies&s=all&fiche=croissance')
assert.equal(keepPlayerTab('?onglet=licencies', '/bilan/joueurs', '?onglet=licencies'), '?onglet=licencies')
// Réponse à une question : ses paramètres, plus l'onglet
assert.equal(keepPlayerTab('?r=xyz', '/bilan/question/joueurs', '?r=xyz&onglet=avis'), '?r=xyz&onglet=avis')
// Onglet Matchs (16/12) : « Liste | Suivi » gardé d'un joueur à l'autre, le match visé par « ▶ » jamais
assert.equal(tabOf('?onglet=matchs', PLAYER_TABS, 'profil'), 'matchs')
assert.equal(matchsViewOf('?onglet=matchs'), 'liste')
assert.equal(matchsViewOf('?onglet=matchs&matchs=suivi'), 'suivi')
assert.equal(withMatchsView('?onglet=matchs', 'suivi'), '?onglet=matchs&matchs=suivi')
assert.equal(withMatchsView('?onglet=matchs&matchs=suivi', 'liste'), '?onglet=matchs')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=matchs&matchs=suivi'), '?onglet=matchs&matchs=suivi')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=videos&match=ev-1'), '?onglet=matchs')

// Vue du radar de la comparaison : défaut selon l'écran, choix toujours écrit, a= b= c= gardés
assert.equal(radarViewOf('?a=1&b=2', false), 'complet')
assert.equal(radarViewOf('?a=1&b=2', true), 'familles')
assert.equal(radarViewOf('?a=1&radar=complet', true), 'complet')
assert.equal(radarViewOf('?radar=zzz', false), 'complet')
assert.equal(withRadarView('?a=1&b=2&c=3', 'familles'), '?a=1&b=2&c=3&radar=familles')
assert.equal(withRadarView('?a=1&radar=familles&evenement=e', 'complet'), '?a=1&evenement=e&radar=complet')

// Fiche d'un joueur : la vue du radar suit d'un joueur à l'autre, avec l'onglet, sans écraser la liste d'origine
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=avis&radar=familles'), '?onglet=avis&radar=familles')
assert.equal(keepPlayerTab('?onglet=licencies&club=x', '/bilan/joueurs', '?onglet=licencies&club=x&fiche=avis&radar=complet'), '?onglet=licencies&club=x&fiche=avis&radar=complet')
assert.equal(keepPlayerTab('?r=xyz', '/bilan/question/joueurs', '?r=xyz&onglet=avis&radar=zzz'), '?r=xyz&onglet=avis')
assert.equal(keepPlayerTab('', '/joueurs', '?radar=familles'), '?radar=familles')
// Onglet Avis : un seul segment « Complet | Par famille | Tableau » (même ?radar=…) ; la comparaison ignore « tableau »
assert.equal(avisViewOf('?onglet=avis', false), 'complet')
assert.equal(avisViewOf('?onglet=avis', true), 'familles')
assert.equal(avisViewOf('?onglet=avis&radar=tableau', true), 'tableau')
assert.equal(withAvisView('?onglet=avis&radar=familles', 'tableau'), '?onglet=avis&radar=tableau')
assert.equal(radarViewOf('?radar=tableau', true), 'familles')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=avis&radar=tableau'), '?onglet=avis&radar=tableau')

// « Ma page » du jeune (/moi, 09/11) : six onglets ; adresse d'abord, sinon le dernier ouvert sur l'appareil, sinon
// Aujourd'hui ; onglet inconnu ou caché (Mes matchs pour un sport sans match) : Aujourd'hui, jamais caché.
assert.deepEqual([...ME_TABS], ['aujourdhui', 'tests', 'matchs', 'cahier', 'lampe', 'moi'])
assert.equal(meTabOf('', null), 'aujourdhui')
assert.equal(meTabOf('', 'cahier'), 'cahier')
assert.equal(meTabOf('?onglet=tests', 'cahier'), 'tests')
assert.equal(meTabOf('?onglet=aujourdhui', 'moi'), 'aujourdhui')
assert.equal(meTabOf('?joueur=demo-p-6&onglet=lampe', null), 'lampe')
assert.equal(meTabOf('?joueur=demo-p-6', 'moi'), 'moi')
assert.equal(meTabOf('?onglet=zzz', 'moi'), 'aujourdhui')
assert.equal(meTabOf('', 'zzz'), 'aujourdhui')
assert.equal(meTabOf('?onglet=matchs', null, ['matchs']), 'aujourdhui')
assert.equal(meTabOf('', 'matchs', ['matchs']), 'aujourdhui')
assert.equal(meTabOf('?onglet=matchs', null, []), 'matchs')
assert.equal(meTabOf('?onglet=aujourdhui', null, ['aujourdhui']), 'aujourdhui')
// Écriture : toujours écrit (même Aujourd'hui, pour que « Retour » rouvre le même onglet), ?joueur= de l'aperçu gardé
assert.equal(withMeTab('', 'moi'), '?onglet=moi')
assert.equal(withMeTab('?onglet=moi', 'aujourdhui'), '?onglet=aujourdhui')
assert.equal(withMeTab('?joueur=demo-p-6', 'cahier'), '?joueur=demo-p-6&onglet=cahier')
assert.equal(withMeTab('?joueur=demo-p-6&onglet=cahier', 'tests'), '?joueur=demo-p-6&onglet=tests')

console.log('onglets : ok')
