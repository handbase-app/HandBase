# Droits d'accès de la suite Nextar : le contrat

Les droits de chacun se règlent à UN endroit : la page « Accès » de l'appli Nextar. Chaque appli les LIT ; aucune ne les écrit.
Code : `supabase/functions/acces/` (fonction), `supabase/090_acces_suite.sql` (droits), `supabase/091_comptes_gestion.sql`
(serveur des comptes). Essais : `npx jiti tools/test-acces.ts` et `bash tools/essai-sql-090/lancer.sh`.

## Trois règles

1. **`regle: false` = l'appli ne change rien** : elle garde exactement son comportement d'avant (sa liste, son mot de passe…).
2. **`regle: true, acces: false` = pas d'accès.** Rien n'est supprimé : la personne retrouve son travail si l'accès est rouvert.
3. **Pas de réponse = la dernière réponse connue** (24 h au plus), puis le comportement d'avant pour les personnes jamais lues.
   Une panne ne doit ni ouvrir une appli coupée, ni enfermer quelqu'un dehors. Un administrateur a toujours `acces: true`.

Le contrôle se fait **côté serveur** de l'appli, jamais seulement dans la page.

## Lire les droits d'une personne

L'appli a le jeton d'accès du compte Nextar (porte unique). La réponse ne concerne que l'appli qui a demandé ce jeton.

```http
POST <adresse de l'appli Nextar>/functions/v1/acces
apikey: <clé publique de la base>
Content-Type: application/json

{ "action": "droits", "appli": "training", "jeton": "<jeton d'accès du compte Nextar>" }
```

## Lire le registre (serveur d'une appli)

Pour un serveur qui tient ses propres sessions. À relire toutes les 5 minutes et à garder sur disque.

```http
POST <adresse de l'appli Nextar>/functions/v1/acces
apikey: <clé publique de la base>
X-Nextar-Cle: <clé de ce serveur>

{ "action": "registre", "appli": "studio" }
```

Réponse : `{ "appli", "le", "personnes": [ { "sub", …droits } ] }`. `sub` est l'identifiant du compte Nextar (le même que dans le
jeton). Seules les personnes réglées pour cette appli y sont ; une personne absente vaut `regle: false`. Jamais d'adresse e-mail.

La clé se fabrique au hasard (32 octets) et reste sur ce serveur ; la fonction n'a que son empreinte SHA-256 (`ACCES_CLES`).

## Les droits

```json
{
  "regle": true, "acces": true,
  "personne": "<uuid>", "nom": "Marc D.", "administrateur": false,
  "niveau": "modifier", "calque": true, "equipes": ["U18"],
  "staffs": [{ "id": "s_…", "nom": "Staff U18", "role": "responsable", "equipes": ["U18"] }],
  "cle": { "exigee": true, "enregistrees": 1 }
}
```

| Champ | Sens |
|---|---|
| `nom` | LE nom affiché, à montrer tel quel. L'appli ne redemande jamais de nom. |
| `equipes` | équipes ouvertes, nom sans la saison ; `null` : toutes ; `[]` : aucune |
| `niveau`, `calque` | Studio : `regarder` ou `modifier` le factuel commun ; a-t-il son calque de travail |
| `role` | l'appli Nextar : `admin`, `preparateur`, `observateur`… ; MyMove : `joueur` ou `staff` |
| `staffs` | staffs de la personne ; `role` : `responsable`, `sequenceur`, `lecteur` ; l'`id` a la forme des calques de staff de Studio |
| `cle.exigee` | clé d'accès attendue (administrateur, responsable de staff). **À ne pas imposer** tant que le serveur des comptes ne les propose pas. |
| `raison: "preuve_requise"` | première fois, connexion par mot de passe : inviter à passer par Google ou le code reçu par e-mail |

Erreurs : `401` jeton ou clé refusés, `400` demande illisible, `503 non_configure` réglage absent (traiter comme « pas de réponse »).

## Ce que chaque appli branche

| Appli | `appli` | Lecture | À faire |
|---|---|---|---|
| Studio (ordinateur) | `studio` | registre | porte : `acces` ; écriture du factuel commun : `niveau` ; calque perso : `calque` ; calques de staff et rôles : `staffs` à la place de sa liste locale ; matchs montrés : `equipes` |
| Training | `training` | droits à la connexion, ou registre | sa liste d'adresses autorisées ne sert plus que pour `regle: false` ; séances filtrées par `equipes` |
| MyMove | `mymove` | droits | `role` et `equipes` ; pour un joueur, le lien d'équipe et la validation restent pour `regle: false` |
| NEXTAR LIVE | `live` | droits | filmer reste libre ; l'ENVOI à Nextar demande `acces: true` (contrôlé par le serveur qui reçoit) |
| Partenaires | `partenaires` | droits ou registre | `acces` ; dans la liste des applis de la suite (`VITE_APPLIS_NEXTAR`) son slug est `partners`, ici c'est `partenaires` |

Chaque appli lue par jeton doit avoir son identifiant OAuth dans `ACCES_CLIENTS` ; chaque serveur, son empreinte dans `ACCES_CLES`.

## Mise en service

1. Serveur des comptes : passer `091`, poser l'empreinte de la clé de gestion (`insert` en tête du fichier).
2. Relais interne vers le serveur des comptes : laisser passer `POST /rest/v1/rpc/hb_comptes_gestion`, et rien d'autre de plus.
3. Vraie base : sauvegarde, puis `090`. Contrôle attendu : `5 18 5 0 0`.
4. Fonction `acces` (avec le dossier voisin `compte-nextar`, dont elle reprend la vérification des jetons) et `ACCES_COMPTES_CLE`.
5. Publier l'appli. Sans `090`, la page ne paraît nulle part : l'ordre 3 → 5 peut être coupé à tout moment sans casse.
6. Applis une par une : `ACCES_CLIENTS` ou `ACCES_CLES`, puis leur branchement.

Clés d'accès, plus tard, sur le serveur des comptes : `GOTRUE_PASSKEY_ENABLED=true`, `GOTRUE_WEBAUTHN_RP_ID` (le domaine, il ne se
change plus ensuite sans refaire toutes les clés), `GOTRUE_WEBAUTHN_RP_ORIGINS` (les adresses exactes) et
`GOTRUE_WEBAUTHN_RP_DISPLAY_NAME`. Le bouton « Ajouter » remplace alors « bientôt » tout seul.

Retour arrière : section « RETOUR ARRIÈRE » à la fin de `090` et de `091` ; retirer la fonction suffit à rendre `503` aux autres applis.
