import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { db, newId, saveMany, type Assignment } from '../db'
import { useAssignments, useUnits } from '../installation'
import { accessBadge, assignmentHasTeams, teamKey, teamNames, teamOptions, teamsSupported, type TeamOption } from '../perimeter'
import { supabase } from '../sync'
import { ask } from './Confirm'
import { FormActions, FormWindow } from './FormWindow'
import { Segmented } from './ui'

/*
 * ACCÈS LIMITÉ À CERTAINES ÉQUIPES (maquette 74, supabase/089_acces_equipes.sql, règle dans src/perimeter.ts).
 *  - ChoixAcces : le réglage « Ce qu'il voit » (Tout le club / Certaines équipes, équipes à cocher avec leur nombre de
 *    joueurs) ; dans la fenêtre « Ouvrir l'accès » d'une demande (écran A, src/components/CompteClub.tsx) et dans la fenêtre
 *    « Ce que voit … » de Réglages → Utilisateurs (écran D) ;
 *  - FenetreAcces : cette fenêtre de Réglages → Utilisateurs : elle récrit les affectations du membre (champ equipes) ;
 *  - useAccessBadge : « Tout le club », « N1 seulement » sur la carte d'un membre.
 * Équipes proposées : les groupes créés par un administrateur (ni privés, ni « Mon staff », ni pôle, ni sélection, non
 * archivés), par nom sans saison : la N1 de la saison suivante garde l'accès. Administrateurs seulement (structure).
 */

export type ModeAcces = 'club' | 'equipes'

/** Identifiants des administrateurs (créateurs des groupes qui comptent comme équipes), lus une fois par lancement. */
let adminsLus: Promise<Set<string>> | null = null
export function useAdminIds(): Set<string> | null {
  const [ids, setIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!supabase) return setIds(new Set())
    adminsLus ??= Promise.resolve(supabase.rpc('hb_members')).then(({ data, error }) => {
      if (error) {
        adminsLus = null
        return new Set<string>()
      }
      return new Set(((data ?? []) as { user_id: string; role: string | null }[]).filter((p) => p.role === 'admin').map((p) => p.user_id))
    })
    let on = true
    void adminsLus.then((s) => on && setIds(s))
    return () => {
      on = false
    }
  }, [])
  return ids
}

/**
 * Le serveur lit-il les équipes (supabase/089 passé) ? Demandé à chaque fois (pas de cache) : avant d'écrire des équipes, et
 * pour proposer « Certaines équipes ». Sans 089, une affectation avec équipes donnerait toute son unité (tout le club).
 */
export async function serverReadsTeams(): Promise<boolean> {
  if (!supabase || !navigator.onLine) return false
  try {
    const { error } = await supabase.rpc('hb_scope_limite')
    return teamsSupported(error)
  } catch {
    return false
  }
}

/** Même question, pour l'affichage : null pendant la lecture. */
export function useTeamsSupported(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let on = true
    void serverReadsTeams().then((v) => on && setOk(v))
    return () => {
      on = false
    }
  }, [])
  return ok
}

/** Équipes proposées (groupes de l'appareil : un administrateur les a tous). */
export function useTeamOptions(admins: Set<string> | null): TeamOption[] | null {
  const groups = useLiveQuery(() => db.groups.toArray(), [])
  return useMemo(() => (groups && admins ? teamOptions(groups, admins) : null), [groups, admins])
}

/** Le réglage « Ce qu'il voit ». `teams` : noms d'équipes cochés (sans saison). */
export function ChoixAcces({
  mode,
  onMode,
  teams,
  onTeams,
  options,
  supported,
}: {
  mode: ModeAcces
  onMode: (m: ModeAcces) => void
  teams: string[]
  onTeams: (t: string[]) => void
  options: TeamOption[] | null
  /** Le serveur lit-il les équipes (089) ? Sinon (ou pas encore su) : « Certaines équipes » n'est pas proposé. */
  supported: boolean | null
}) {
  // Serveur sans 089 : rien à choisir (tout le club, comme avant).
  if (supported !== true && mode === 'club') return null
  const coches = new Set(teams.map(teamKey))
  // Une équipe cochée qui n'a plus de groupe (renommé, archivé) : gardée dans la liste, à décocher si besoin.
  const orphelines = teams.filter((t) => !options?.some((o) => o.key === teamKey(t)))
  const basculer = (label: string) => {
    const k = teamKey(label)
    onTeams(coches.has(k) ? teams.filter((t) => teamKey(t) !== k) : [...teams, label])
  }
  return (
    <div className="flex flex-col gap-1.5" data-testid="ce-qu-il-voit">
      <span className="label mb-0">Ce qu’il voit</span>
      <Segmented<ModeAcces>
        value={mode}
        onChange={onMode}
        label="Ce qu’il voit"
        options={[
          { value: 'club', label: 'Tout le club' },
          { value: 'equipes', label: 'Certaines équipes' },
        ]}
      />
      {mode === 'equipes' &&
        (options === null ? (
          <p className="text-[11px] text-muted">Lecture des équipes…</p>
        ) : !options.length && !orphelines.length ? (
          <p className="text-[11px] text-muted">
            Aucune équipe pour l’instant : une équipe, c’est un groupe du staff créé par un administrateur (« N1 Club 2026-2027 »).
          </p>
        ) : (
          <>
            <div className="max-h-64 overflow-y-auto rounded-md border border-line" role="group" aria-label="Équipes">
              {[...(options ?? []).map((o) => ({ label: o.label, players: o.players as number | null })), ...orphelines.map((label) => ({ label, players: null }))].map((o) => {
                const on = coches.has(teamKey(o.label))
                return (
                  <label key={teamKey(o.label)} className={`flex min-h-11 cursor-pointer items-center gap-2 px-3 text-xs hover:bg-panel-2 ${on ? 'bg-accent/10' : ''}`}>
                    <input type="checkbox" checked={on} onChange={() => basculer(o.label)} />
                    <span className="min-w-0 flex-1 truncate font-bold">{o.label}</span>
                    <span className="shrink-0 text-[11px] text-muted">
                      {o.players === null ? 'plus de groupe' : `${o.players} joueur${o.players > 1 ? 's' : ''}`}
                    </span>
                  </label>
                )
              })}
            </div>
            <p className="text-[11px] text-muted">
              Les joueurs des équipes cochées, leurs matchs et leurs vidéos. Rien d’autre. L’accès suit l’équipe d’une saison à l’autre.
            </p>
            {!teams.length && <p className="text-[11px] text-amber-300">Coche au moins une équipe.</p>}
          </>
        ))}
    </div>
  )
}

/** Équipes déjà réglées sur les affectations d'un membre (vide : « Tout le club »). */
export function equipesDe(assignments: readonly Assignment[]): { mode: ModeAcces; teams: string[] } {
  const avec = assignments.filter(assignmentHasTeams)
  if (!avec.length) return { mode: 'club', teams: [] }
  const seen = new Map<string, string>()
  for (const a of avec) for (const t of teamNames(a.equipes)) if (teamKey(t) && !seen.has(teamKey(t)!)) seen.set(teamKey(t)!, t.trim())
  return { mode: 'equipes', teams: [...seen.values()] }
}

/** « Tout le club », « N1 seulement »… sur la carte d'un membre (écran D). */
export function useAccessBadge() {
  const all = useAssignments()
  const units = useUnits()
  return useMemo(() => {
    const byUser = new Map<string, Assignment[]>()
    for (const a of all) byUser.set(a.userId, [...(byUser.get(a.userId) ?? []), a])
    const unit = new Map(units.map((u) => [u.id, u]))
    // Base d'un seul club (la vraie base hand) : « Tout le club » ; sinon, pour un administrateur, « Toute la base ».
    const roots = units.filter((u) => !u.parentId || !unit.has(u.parentId))
    const unClub = roots.length > 0 && roots.every((u) => !!u.clubNumber?.trim())
    return (userId: string, admin: boolean) =>
      admin && !unClub
        ? 'Toute la base'
        : accessBadge(byUser.get(userId) ?? [], {
        admin,
        unitName: (id) => unit.get(id)?.name,
        isClub: (id) => !!unit.get(id)?.clubNumber?.trim(),
      })
  }, [all, units])
}

/** Unité par défaut d'une nouvelle affectation : la racine de la structure (un club d'abord). */
function uniteRacine(units: readonly { id: string; name: string; parentId?: string; clubNumber?: string }[]) {
  const roots = units.filter((u) => !u.parentId || !units.some((x) => x.id === u.parentId))
  return [...roots].sort((a, b) => Number(!a.clubNumber?.trim()) - Number(!b.clubNumber?.trim()) || a.name.localeCompare(b.name, 'fr'))[0]
}

/**
 * Fenêtre « Ce que voit … » (Réglages → Utilisateurs, écran D) : même réglage qu'à l'acceptation. Enregistrer récrit ses
 * affectations (equipes posé, ou retiré pour « Tout le club ») ; sans affectation, une sur l'unité racine. Son téléphone suit
 * tout seul (le serveur filtre ; son appareil relit son périmètre).
 */
export function FenetreAcces({
  userId,
  name,
  role,
  onClose,
}: {
  userId: string
  name: string
  role: 'preparateur' | 'observateur'
  onClose: (texte?: string) => void
}) {
  const all = useAssignments()
  const units = useUnits()
  const admins = useAdminIds()
  const options = useTeamOptions(admins)
  const supported = useTeamsSupported()
  const siennes = useMemo(() => all.filter((a) => a.userId === userId), [all, userId])
  const depart = useMemo(() => equipesDe(siennes), [siennes])
  const [mode, setMode] = useState<ModeAcces>(depart.mode)
  const [teams, setTeams] = useState<string[]>(depart.teams)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const pret = mode === 'club' || teams.length > 0

  // Retour à « Tout le club » d'un compte limité : il verra tout ; on le dit avant d'enregistrer.
  const elargit = depart.mode === 'equipes' && mode === 'club'

  async function enregistrer() {
    if (elargit && !(await ask(`${name} verra alors TOUT LE CLUB : tous les joueurs, tous les matchs et leurs avis. Continuer ?`, { ok: 'Oui, tout le club', danger: false })))
      return
    setBusy(true)
    setErr('')
    try {
      // Jamais d'équipes sur un serveur qui ne les lit pas (089 pas passé) : elles y donneraient tout le club.
      if (mode === 'equipes' && !(await serverReadsTeams())) throw new Error('Le serveur ne sait pas encore limiter un accès à certaines équipes : rien n’a été changé.')
      const equipes = mode === 'equipes' ? teams.map((t) => t.trim()) : null
      const rows: Assignment[] = siennes.map((a) => {
        const { equipes: _avant, ...reste } = a
        return (equipes ? { ...reste, equipes } : { ...reste, equipes: null }) as Assignment
      })
      if (!rows.length) {
        const u = uniteRacine(units)
        if (!u) throw new Error('La structure n’a pas encore d’unité (Réglages → Structure et sport).')
        rows.push({ id: newId(), userId, unitId: u.id, role, userName: name, ...(equipes ? { equipes } : {}) } as Assignment)
      }
      await saveMany<Assignment>('assignments', rows)
      onClose(equipes ? `${name} voit maintenant : ${equipes.join(' · ')} seulement.` : `${name} voit maintenant tout le club.`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <FormWindow title={`Ce que voit ${name}`} onClose={() => onClose()} width={520}>
      <ChoixAcces mode={mode} onMode={setMode} teams={teams} onTeams={setTeams} options={options} supported={supported} />
      {supported === false && depart.mode === 'club' && (
        <p className="text-[11px] text-muted">Il voit tout le club. L’accès à certaines équipes arrive avec la prochaine mise à jour du serveur.</p>
      )}
      {elargit && <p className="text-[11px] text-amber-300">« Tout le club » : il verra tous les joueurs du club, tous les matchs et leurs avis.</p>}
      <p className="text-[11px] text-muted">Son téléphone suit tout seul, à sa prochaine synchronisation.</p>
      {err && <p className="text-[11px] text-red-300">{err}</p>}
      <FormActions>
        <button type="button" className="btn-primary text-xs" disabled={busy || !pret} onClick={() => void enregistrer()}>
          {busy ? '…' : 'Enregistrer'}
        </button>
        <button type="button" className="btn text-xs text-muted" disabled={busy} onClick={() => onClose()}>
          Annuler
        </button>
      </FormActions>
    </FormWindow>
  )
}

/** Pastille « Tout le club », « N1 seulement » (maquette 74, écran D). */
export function AccessBadge({ text }: { text: string }) {
  const limite = text.endsWith(' seulement') || text === 'Aucune équipe'
  return (
    <span
      data-testid="acces-membre"
      className={`mt-1 inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold ${limite ? 'bg-accent/15 text-accent' : 'bg-panel-2 text-fg'}`}
    >
      {text}
    </span>
  )
}

/** Ligne « Ton accès : N1 · 20 joueurs » en haut de la liste des joueurs d'un compte limité (écran B). */
export function LigneAcces({ text }: { text: string }) {
  return (
    <p className="mx-auto mb-2 w-full max-w-3xl rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-accent" data-testid="ton-acces">
      {text}
    </p>
  )
}
