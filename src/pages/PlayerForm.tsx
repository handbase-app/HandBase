import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useBack, useTargetLabel } from '../backNav'
import { CourtPicker } from '../components/CourtPicker'
import { department } from '../components/PlayerFilter'
import { poleSites } from '../poles'
import { departmentChoices, officialRegions, regionLabel, useRegions } from '../lists'
import { ProposePlayer } from '../components/ProposePlayer'
import { Collapsible, CriterionInput, getMe, groupBy, NumberField, photoSrc, playerName, resizeImage, Segmented } from '../components/ui'
import { alive, criterionApplies, db, lateralityLabel, newId, POLE_EXITS, POLE_PROGRAMMES, poleSummary, positionLabel, save, today, type HeightSource, type Measurement, type PoleExit, type PolePeriod, type Player } from '../db'
import { SEX_LABEL_ONE, w } from '../gender'
import { poleBlockMessage, poleIssues } from '../poleChecks'
import { useLevels, useUnits } from '../installation'
import {
  comiteName,
  ligueName,
  SELECTION_CATEGORIES,
  SELECTION_EXITS,
  selectionBlockMessage,
  selectionIssues,
  selectionLevelOfUnit,
  selectionSummary,
  suggestCategory,
  type SelectionCategory,
  type SelectionExit,
  type SelectionLevel,
  type SelectionPeriod,
} from '../selections'
import { latestByPlayer } from './Players'
import { can, useRole } from '../roles'
import { usePoleLeader } from '../components/PoleGroup'
import { categoryName, sportContent } from '../sportContent'
import { cleanUsualTeam, LEVELS, seasonCategory, TEAM_NUMBERS, teamSummary, upperCategories, type UsualTeam } from '../rencontres'

type Values = Record<string, number | string | undefined>

export default function PlayerForm() {
  const { id } = useParams()
  const editing = !!id
  const nav = useNavigate()
  const role = useRole()
  const listedRegions = useRegions()
  const regions = listedRegions.length ? listedRegions : officialRegions()
  const [params] = useSearchParams()
  // `retour` : écran où revenir quand l'historique ne le connaît pas (adresse interne à l'appli uniquement).
  const retour = params.get('retour')
  const back = retour && retour.startsWith('/') && !retour.startsWith('//') ? retour : null
  // Annuler, « ← », et Enregistrer d'une fiche existante : l'écran d'où l'on vient, par l'historique, dans le même état
  // (fiche dans un événement ou un groupe, notation, liste…) ; ouvert directement : `retour`, sinon la fiche ou la liste.
  // Nom de la fiche telle qu'ouverte (libellé du retour vers elle, pas la saisie en cours).
  const [shownName, setShownName] = useState('')
  const backName = useTargetLabel(back?.replace(/[?#].*$/, ''))
  const leave = useBack(back ?? (id ? `/joueurs/${id}` : '/joueurs'), back ? (backName ?? 'RETOUR') : id ? shownName || 'FICHE DU JOUEUR' : 'JOUEURS')
  const criteria = useLiveQuery(() => db.criteria.orderBy('order').toArray().then((cs) => alive(cs).filter((c) => c.active && c.kind === 'factual')))
  const [p, setP] = useState<Partial<Player>>({})
  const [values, setValues] = useState<Values>({})
  const [initial, setInitial] = useState<Values>({})
  const [testDate, setTestDate] = useState(today())
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(!editing)
  // Bloc « Pôle Espoirs » : modifiable par les dirigeants d'un pôle et les administrateurs seulement (can.editPoles,
  // src/roles.ts) ; les autres comptes, Ligue comprise, voient les périodes sans pouvoir les changer.
  const poleLeader = usePoleLeader()
  const editPoles = can.editPoles(role, poleLeader.any)
  // Bloc « Sélections » (src/selections.ts) : comités et ligues de la structure, rangés par nom.
  const units = useUnits()
  const levels = useLevels()
  const selUnits = (lv: SelectionLevel) => units.filter((u) => selectionLevelOfUnit(u, levels) === lv).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const unitOf = (id?: string) => (id ? units.find((u) => u.id === id) : undefined)
  // Nom gardé sur la période : « Comité de l'Ain », « Ligue Occitanie » (lisible sans la structure).
  const unitNameOf = (id: string | undefined, level: 'comite' | 'ligue') => {
    const u = unitOf(id)
    return u ? (level === 'comite' ? comiteName(u.name, u.departments) : ligueName(u.name)) : undefined
  }

  useEffect(() => {
    if (!id) return
    void (async () => {
      const player = await db.players.get(id)
      if (!player) return nav('/joueurs')
      const ms = await db.measurements.where('playerId').equals(id).toArray()
      const latest = latestByPlayer(ms).get(id)
      const v: Values = {}
      latest?.forEach((m, cid) => (v[cid] = m.value))
      setP(player)
      setShownName(playerName(player))
      setValues(v)
      setInitial(v)
      setLoaded(true)
    })()
  }, [id, nav])

  const set = <K extends keyof Player>(k: K, v: Player[K]) => setP((x) => ({ ...x, [k]: v }))
  // « Mon équipe » (src/rencontres.ts, supabase/056) : daté seulement quand on y touche ; sinon la valeur lue repart telle
  // quelle et le serveur garde la plus récente (le jeune a pu la changer depuis sa page entre-temps).
  const teamCodes = sportContent().youthCategories.map((c) => c.code)
  const setTeam = (patch: Partial<Pick<UsualTeam, 'n' | 'level' | 'playsIn'>>) =>
    setP((x) => {
      const cur = { n: x.usualTeam?.n, level: x.usualTeam?.level, playsIn: x.usualTeam?.playsIn, ...patch }
      return { ...x, usualTeam: { ...cleanUsualTeam(cur, teamCodes), at: new Date().toISOString(), src: 'staff' } }
    })

  // Garde-fou des périodes de pôle (src/poleChecks.ts) : sortie avant l'entrée refusée, le reste en simple avertissement.
  // Seulement pour qui peut modifier les périodes : une date ancienne qu'on ne peut pas corriger ne bloque pas la fiche.
  const poleChecks = editPoles ? poleIssues(p.poles, { today: today(), birthDate: p.birthDate, sex: p.sex }) : []
  // Même garde-fou pour les sélections : sortie avant l'entrée refusée ; chevauchement dans le même groupe, date à plus d'un
  // an, comité / ligue / catégorie manquant : avertissements.
  const selChecks = selectionIssues(p.selections, { today: today(), sex: p.sex })

  async function submit() {
    if (!p.firstName?.trim() || !p.lastName?.trim()) {
      setError('Le prénom et le nom sont obligatoires.')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const poleBlock = poleBlockMessage(poleChecks) ?? selectionBlockMessage(selChecks)
    if (poleBlock) {
      setError(poleBlock)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const player = await save<Player>('players', {
      ...p,
      motherHeightSource: p.motherHeight !== undefined ? (p.motherHeightSource ?? 'declaree') : undefined,
      fatherHeightSource: p.fatherHeight !== undefined ? (p.fatherHeightSource ?? 'declaree') : undefined,
      id: p.id ?? newId(),
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
    } as Player)
    const author = getMe() || undefined
    for (const [cid, v] of Object.entries(values)) {
      if (v === undefined || v === '' || v === initial[cid]) continue
      await save<Measurement>('measurements', { id: newId(), playerId: player.id, criterionId: cid, value: v, date: testDate, author })
    }
    // Fiche modifiée : retour à l'écran d'origine ; nouvelle fiche : on l'ouvre, à la place du formulaire.
    if (editing) leave.exit()
    else nav(back ?? `/joueurs/${player.id}`, { replace: true })
  }

  if (!loaded || !criteria) return <div className="py-20 text-center text-sm text-muted">Chargement…</div>
  // Observateur : il propose une fiche minimale, et ne modifie que la sienne tant qu'elle n'est pas traitée.
  if (!can.editPlayers(role)) {
    if (editing && !can.editPlayer(role, p))
      return <div className="py-20 text-center text-sm text-muted">Ton rôle (observateur) ne permet pas de modifier cette fiche.</div>
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-lg font-extrabold">{editing ? 'Modifier ma proposition' : `Proposer ${w(p.sex).unJoueur}`}</h1>
        <ProposePlayer initial={editing ? p : undefined} onDone={(pl) => (pl && !editing ? nav(`/joueurs/${pl.id}`, { replace: true }) : leave.exit())} />
      </div>
    )
  }

  // Profil rapide seulement (gabarit + critères physiologiques) : de quoi repérer un joueur vite.
  // Les tests détaillés se saisissent ensuite, fiche enregistrée, avec « Nouvelle séance de tests ».
  // Catégories du profil physique : celles du sport de l'installation (src/sportContent.ts).
  const content = sportContent()
  const ownCat = seasonCategory(p.birthDate, today(), content.youthCategories)
  const upper = upperCategories(ownCat, content.youthCategories, p.usualTeam?.playsIn)
  const shown = criteria.filter((c) => criterionApplies(c, p.position) && content.profileCategories.includes(c.category))
  const testsFilled = shown.filter((c) => values[c.id] !== undefined && values[c.id] !== '' && values[c.id] !== initial[c.id]).length

  return (
    <div className="flex flex-col gap-3 pb-16">
      <h1 className="text-lg font-extrabold">{editing ? 'Modifier la fiche' : w(p.sex).NouveauJoueur}</h1>

      {error && <div className="rounded-md border border-red-500/50 bg-red-500/10 p-3 text-xs text-red-300">{error}</div>}

      {/* Identité : toujours visible (prénom et nom obligatoires). */}
      <div className="card flex flex-col gap-3 p-4">
        <div className="flex items-start gap-4">
        {/* Photo */}
        <label className="flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-line text-muted hover:border-accent">
          {photoSrc(p.photo) ? (
            <img src={photoSrc(p.photo)} alt="" className="h-full w-full object-cover" />
          ) : (
            <>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
              <span className="mt-1 text-[10px]">Photo {w(p.sex).joueur}</span>
            </>
          )}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (f) set('photo', await resizeImage(f))
            }}
          />
        </label>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="label">Nom *</span>
              <input className="field" value={p.lastName ?? ''} onChange={(e) => set('lastName', e.target.value)} />
            </div>
            <div>
              <span className="label">Prénom *</span>
              <input className="field" value={p.firstName ?? ''} onChange={(e) => set('firstName', e.target.value)} />
            </div>
          </div>
          <div>
            <span className="label">Date de naissance</span>
            <input type="date" className="field" value={p.birthDate ?? ''} onChange={(e) => set('birthDate', e.target.value || undefined)} />
          </div>

          <div>
            <span className="label">Sexe</span>
            <Segmented
              value={p.sex}
              onChange={(v) => set('sex', v)}
              options={[
                { value: 'M', label: SEX_LABEL_ONE.M },
                { value: 'F', label: SEX_LABEL_ONE.F },
              ]}
            />
          </div>
          </div>
        </div>
      </div>

      <Collapsible title="Profil sportif" summary={[positionLabel(p.position) !== '—' && positionLabel(p.position), lateralityLabel(p.laterality, p.sex)].filter(Boolean).join(' · ') || 'Poste, latéralité'} defaultOpen={!editing || params.get('ouvrir') === 'poste'}>
        <div>
          <span className="label">Poste</span>
          <CourtPicker
            value={p.position}
            secondary={p.secondaryPositions}
            onChange={(pos, sec) => setP((x) => ({ ...x, position: pos, secondaryPositions: sec.length ? sec : undefined }))}
          />
        </div>
        <div>
          <span className="label">Latéralité</span>
          <Segmented
            value={p.laterality}
            onChange={(v) => set('laterality', v)}
            options={[
              { value: 'droitier', label: lateralityLabel('droitier', p.sex) },
              { value: 'gaucher', label: lateralityLabel('gaucher', p.sex) },
              { value: 'ambidextre', label: 'Ambidextre' },
            ]}
          />
        </div>
      </Collapsible>

      <Collapsible title="Club et licence" summary={[p.club, p.license, p.team].filter(Boolean).join(' · ') || 'Club, licence, équipe, département, nationalité, internat'}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="label">Équipe</span>
            <input className="field" placeholder="Senior A" value={p.team ?? ''} onChange={(e) => set('team', e.target.value)} />
          </div>
          <div>
            <span className="label">Licence</span>
            <input className="field" value={p.license ?? ''} onChange={(e) => set('license', e.target.value)} />
          </div>
          <div>
            <span className="label">Catégorie / niveau</span>
            <input className="field" placeholder={content.examples.category} value={p.category ?? ''} onChange={(e) => set('category', e.target.value)} />
          </div>
          <div>
            <span className="label">Club</span>
            <input className="field" value={p.club ?? ''} onChange={(e) => set('club', e.target.value)} />
          </div>
          <div>
            <span className="label">Département</span>
            {/* Lu dans le n° de club ou de licence s'il y en a un ; sinon à choisir. */}
            <select
              className="field"
              value={p.department ?? ''}
              disabled={!!department({ clubCode: p.clubCode, license: p.license })}
              onChange={(e) => set('department', e.target.value || undefined)}
            >
              <option value="">{department({ clubCode: p.clubCode, license: p.license }) ?? '—'}</option>
              {departmentChoices().map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
              {p.department && !departmentChoices().some((d) => d.value === p.department) && <option value={p.department}>{p.department}</option>}
            </select>
          </div>
          <div>
            <span className="label">Nationalité</span>
            <input className="field" placeholder="France" value={p.nationality ?? ''} onChange={(e) => set('nationality', e.target.value || undefined)} />
          </div>
        </div>
        <div>
          <span className="label">Internat</span>
          <Segmented
            value={p.boarding === true ? 'oui' : p.boarding === false ? 'non' : undefined}
            onChange={(v) => set('boarding', v === 'oui')}
            options={[
              { value: 'oui', label: 'Oui' },
              { value: 'non', label: 'Non' },
            ]}
          />
        </div>
      </Collapsible>

      <Collapsible title="Équipe en championnat" summary={teamSummary(p, today(), content.youthCategories) || 'Équipe 1, 2 ou 3, niveau, surclassement'}>
        <p className="text-[11px] text-muted">
          Pour savoir où {w(p.sex).leJoueur} joue le week-end (Événements → « Autour de moi »). {w(p.sex).LeJoueur} peut aussi le dire depuis sa page. Toucher
          à nouveau un choix l’efface.
        </p>
        <div>
          <span className="label">Équipe</span>
          <Segmented
            value={p.usualTeam?.n ? String(p.usualTeam.n) : undefined}
            onChange={(v) => setTeam({ n: Number(v) === p.usualTeam?.n ? undefined : (Number(v) as UsualTeam['n']) })}
            options={TEAM_NUMBERS.map((n) => ({ value: String(n), label: `Équipe ${n}` }))}
          />
        </div>
        <div>
          <span className="label">Niveau</span>
          <Segmented
            value={p.usualTeam?.level}
            onChange={(v) => setTeam({ level: v === p.usualTeam?.level ? undefined : v })}
            options={LEVELS.map((l) => ({ value: l.value, label: l.label }))}
          />
        </div>
        {/* Surclassement : seulement les catégories au-dessus de la sienne (ou le choix déjà fait). */}
        {upper.length > 0 && (
          <div>
            <span className="label">Joue en</span>
            <select className="field" value={p.usualTeam?.playsIn ?? ''} onChange={(e) => setTeam({ playsIn: e.target.value || undefined })}>
              <option value="">{ownCat ? `Sa catégorie (${categoryName(ownCat)})` : 'Sa catégorie'}</option>
              {upper.map((c) => (
                <option key={c.code} value={c.code}>
                  {categoryName(c.code)} (surclassement)
                </option>
              ))}
            </select>
          </div>
        )}
      </Collapsible>

      <Collapsible title="Pôle Espoirs" summary={poleSummary(p, regionLabel) || 'Périodes en pôle : pour la liste des sportifs de haut niveau'}>
        {!editPoles ? (
          <>
            <p className="text-[11px] text-muted">Périodes en pôle : seuls les dirigeants du pôle (affectés à son unité) et les administrateurs les modifient, depuis le groupe Pôle ou ici.</p>
            {(p.poles ?? []).filter((x) => x.from || x.to || x.regionId || x.site || x.name).length ? (
              <p className="text-xs">{poleSummary(p, regionLabel)}</p>
            ) : (
              <p className="text-xs text-muted">Aucune période.</p>
            )}
          </>
        ) : (
          <p className="text-[11px] text-muted">Une ligne par période. Sortie vide tant que {w(p.sex).leJoueur} est au pôle ; une sortie se rétablit en effaçant sa date.</p>
        )}
        {editPoles && (p.poles ?? []).map((x, i) => {
          const upd = (patch: Partial<PolePeriod>) => set('poles', (p.poles ?? []).map((y, k) => (k === i ? { ...y, ...patch } : y)))
          const rest = (p.poles ?? []).filter((_, k) => k !== i)
          return (
            <div key={i} className="flex flex-col gap-1.5 rounded-md border border-line p-2">
              <div className="flex items-center gap-2">
                <select className="field min-w-0 flex-1" value={x.regionId ?? ''} onChange={(e) => upd({ regionId: e.target.value || undefined })}>
                  <option value="">{x.name ? `${x.name} (choisir la ligue)` : 'Pôle (ligue)…'}</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      Pôle Espoirs {r.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="shrink-0 px-1 text-muted hover:text-red-400" title="Retirer cette période" onClick={() => set('poles', rest.length ? rest : undefined)}>
                  ✕
                </button>
              </div>
              {/* Site : liste des sites du pôle pour le sexe du joueur (src/poles.ts), ou « Autre site » à taper. */}
              {(() => {
                const sites = poleSites(x.regionId, p.sex)
                const known = !x.site || sites.some((s) => s.site === x.site)
                const other = x.site !== undefined && !known
                const levels = (l: string[]) => l.map((v) => POLE_PROGRAMMES.find((o) => o.value === v)?.short ?? 'accession').join(', ')
                return (
                  <>
                    <select
                      className="field"
                      value={other || x.site === '' ? '__autre' : (x.site ?? '')}
                      onChange={(e) => {
                        const v = e.target.value
                        if (v === '__autre') return upd({ site: '' })
                        const site = sites.find((s) => s.site === v)
                        upd({ site: site ? v : undefined })
                      }}
                    >
                      <option value="">{x.regionId ? 'Site…' : 'Site (choisir d’abord le pôle)…'}</option>
                      {sites.map((s) => (
                        <option key={s.site + s.sex} value={s.site}>
                          {s.site} — {levels(s.levels)}
                        </option>
                      ))}
                      <option value="__autre">Autre site…</option>
                    </select>
                    {(other || x.site === '') && (
                      <input className="field" autoComplete="off" placeholder="Ville du site" value={x.site ?? ''} onChange={(e) => upd({ site: e.target.value })} />
                    )}
                  </>
                )
              })()}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="label">Entrée</span>
                  <input type="date" className="field" value={x.from ?? ''} onChange={(e) => upd({ from: e.target.value || undefined })} />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="label">Sortie (vide = au pôle)</span>
                  <input type="date" className="field" value={x.to ?? ''} onChange={(e) => upd({ to: e.target.value || undefined, exitReason: e.target.value ? x.exitReason : undefined })} />
                </label>
              </div>
              {poleChecks
                .filter((c) => c.index === i)
                .map((c) => (
                  <p key={c.kind + (c.other ?? '')} role={c.level === 'error' ? 'alert' : undefined} className={`text-[11px] ${c.level === 'error' ? 'text-red-400' : 'text-amber-300'}`}>
                    {c.message}
                  </p>
                ))}
              {x.to && (
                <select className="field" value={x.exitReason ?? ''} onChange={(e) => upd({ exitReason: (e.target.value || undefined) as PoleExit | undefined })}>
                  <option value="">Motif de sortie…</option>
                  {POLE_EXITS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )
        })}
        {editPoles && (
          <button type="button" className="btn-ghost text-xs" onClick={() => set('poles', [...(p.poles ?? []), {}])}>
            + Ajouter une période en pôle
          </button>
        )}
      </Collapsible>

      <Collapsible
        title="Sélections"
        summary={selectionSummary(p, unitOf) || 'Comité, ligue, équipe de France : périodes datées'}
      >
        <p className="text-[11px] text-muted">
          Une ligne par période. Sortie vide tant que {w(p.sex).leJoueur} est dans le groupe ; les groupes de sélection (page Groupes) se remplissent tout seuls à partir de ces périodes.
        </p>
        {(p.selections ?? []).map((x, i) => {
          const upd = (patch: Partial<SelectionPeriod>) => set('selections', (p.selections ?? []).map((y, k) => (k === i ? { ...y, ...patch } : y)))
          const rest = (p.selections ?? []).filter((_, k) => k !== i)
          const choices = x.level === 'france' ? [] : selUnits(x.level)
          return (
            <div key={i} className="flex flex-col gap-1.5 rounded-md border border-line p-2">
              <div className="flex items-center gap-2">
                <select
                  className="field min-w-0 flex-1"
                  aria-label="Niveau"
                  value={x.level}
                  onChange={(e) => {
                    const level = e.target.value as SelectionLevel
                    upd({ level, unitId: undefined, unitName: undefined, category: level === 'france' ? (suggestCategory(p.birthDate, x.from ?? today()) as SelectionCategory | undefined) : undefined })
                  }}
                >
                  <option value="comite">Sélection du comité</option>
                  <option value="ligue">Sélection de ligue</option>
                  <option value="france">Équipe de France</option>
                </select>
                <button type="button" className="shrink-0 px-1 text-muted hover:text-red-400" title="Retirer cette période" onClick={() => set('selections', rest.length ? rest : undefined)}>
                  ✕
                </button>
              </div>
              {x.level === 'france' ? (
                <select className="field" aria-label="Catégorie" value={x.category ?? ''} onChange={(e) => upd({ category: (e.target.value || undefined) as SelectionCategory | undefined })}>
                  <option value="">Catégorie…</option>
                  {SELECTION_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      Équipe de France {c}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  className="field"
                  aria-label={x.level === 'comite' ? 'Comité' : 'Ligue'}
                  value={x.unitId ?? ''}
                  onChange={(e) => upd({ unitId: e.target.value || undefined, unitName: unitNameOf(e.target.value, x.level === 'ligue' ? 'ligue' : 'comite') })}
                >
                  <option value="">{x.unitName ? `${x.unitName} (à choisir)` : x.level === 'comite' ? 'Comité…' : 'Ligue…'}</option>
                  {choices.map((u) => (
                    <option key={u.id} value={u.id}>
                      {x.level === 'comite' ? comiteName(u.name, u.departments) : ligueName(u.name)}
                    </option>
                  ))}
                </select>
              )}
              {!(p.sex === 'M' || p.sex === 'F') && (
                <select className="field" aria-label="Masculin ou féminin" value={x.sex ?? ''} onChange={(e) => upd({ sex: (e.target.value || undefined) as 'M' | 'F' | undefined })}>
                  <option value="">Masculin ou féminin…</option>
                  <option value="M">Masculin</option>
                  <option value="F">Féminin</option>
                </select>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="label">Entrée</span>
                  <input type="date" className="field" value={x.from ?? ''} onChange={(e) => upd({ from: e.target.value || undefined })} />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="label">Sortie (vide = en cours)</span>
                  <input type="date" className="field" value={x.to ?? ''} onChange={(e) => upd({ to: e.target.value || undefined, exitReason: e.target.value ? x.exitReason : undefined })} />
                </label>
              </div>
              {selChecks
                .filter((c) => c.index === i)
                .map((c) => (
                  <p key={c.kind + (c.other ?? '')} role={c.level === 'error' ? 'alert' : undefined} className={`text-[11px] ${c.level === 'error' ? 'text-red-400' : 'text-amber-300'}`}>
                    {c.message}
                  </p>
                ))}
              {x.to && (
                <select className="field" aria-label="Motif de sortie" value={x.exitReason ?? ''} onChange={(e) => upd({ exitReason: (e.target.value || undefined) as SelectionExit | undefined })}>
                  <option value="">Motif de sortie…</option>
                  {SELECTION_EXITS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )
        })}
        <button
          type="button"
          className="btn-ghost text-xs"
          onClick={() => set('selections', [...(p.selections ?? []), { level: 'comite', ...((p.sex === 'M' || p.sex === 'F') && { sex: p.sex }), from: today() }])}
        >
          + Ajouter une période de sélection
        </button>
      </Collapsible>

      <Collapsible
        title="Profil physique"
        summary={content.profileSummary ?? (shown.map((c) => c.label).join(', ') || 'Taille, poids, tests')}
        count={testsFilled ? `${testsFilled} saisi${testsFilled > 1 ? 's' : ''}` : undefined}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] text-muted">
            De quoi sortir un profil rapidement ; laisser vide ce qui n’est pas connu. Les tests détaillés (sprint, sauts, force…) se saisissent
            ensuite depuis la fiche : onglet Tests, « Nouvelle séance de tests ».
          </div>
          <div className="w-36 shrink-0">
            <span className="label">Date des tests</span>
            <input type="date" className="field" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
          </div>
        </div>
        {groupBy(shown, (c) => c.category).map(([cat, cs]) => (
          <div key={cat} className="rounded-lg border border-line p-3">
            <div className="section-title">{cat}</div>
            <div className={`grid gap-3 ${cs.every((c) => c.scale === 'number') ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {cs.map((c) => (
                <div key={c.id} className={c.scale === 'number' ? '' : 'flex items-center justify-between gap-3'}>
                  <span className={c.scale === 'number' ? 'label' : 'text-xs font-bold'} title={c.description}>
                    {c.label}
                  </span>
                  <CriterionInput c={c} value={values[c.id]} onChange={(v) => setValues((x) => ({ ...x, [c.id]: v }))} />
                </div>
              ))}
            </div>
          </div>
        ))}
        {editing && <div className="text-[11px] text-muted">Seules les valeurs modifiées sont ajoutées à l'historique, à la date des tests.</div>}
      </Collapsible>

      <Collapsible title="Taille des parents" summary={[p.motherHeight && `mère ${p.motherHeight} cm`, p.fatherHeight && `père ${p.fatherHeight} cm`].filter(Boolean).join(' · ') || 'Facultatif : pour la taille adulte prédite'}>
        <div className="text-[11px] text-muted">Parents biologiques. Sert à estimer la taille adulte ; une taille déclarée est corrigée (souvent surestimée).</div>
        {(
          [
            ['motherHeight', 'motherHeightSource', 'Mère'],
            ['fatherHeight', 'fatherHeightSource', 'Père'],
          ] as const
        ).map(([hk, sk, label]) => (
          <div key={hk} className="grid grid-cols-[1fr_auto] items-end gap-2">
            <div>
              <span className="label">{label}</span>
              <NumberField value={p[hk]} unit="cm" onChange={(v) => set(hk, v)} />
            </div>
            <div className="w-44">
              <Segmented<HeightSource>
                value={p[sk] ?? (p[hk] !== undefined ? 'declaree' : undefined)}
                onChange={(v) => set(sk, v)}
                options={[
                  { value: 'mesuree', label: 'Mesurée' },
                  { value: 'declaree', label: 'Déclarée' },
                ]}
              />
            </div>
          </div>
        ))}
      </Collapsible>

      <Collapsible title="Notes" summary={[p.gaps && 'lacunes', p.notes && 'notes'].filter(Boolean).join(' · ') || 'Lacunes mobilité, observations'}>
        <div>
          <span className="label">Lacunes mobilité / souplesse</span>
          <textarea className="field min-h-16" placeholder="Chaîne P. G ++ / RE…" value={p.gaps ?? ''} onChange={(e) => set('gaps', e.target.value)} />
        </div>
        <div>
          <span className="label">Notes</span>
          <textarea className="field min-h-20" placeholder="Observations…" value={p.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </Collapsible>

      {/* Enregistrer : toujours visible, collé au-dessus de la barre du bas. */}
      <div className="sticky bottom-[var(--nav-b)] z-10 -mx-4 flex items-center gap-3 border-t border-line bg-bg px-4 pt-2 pb-[calc(0.5rem+var(--nav-r))]">
        <button className="btn-save flex-1" onClick={() => void submit()}>
          <span aria-hidden>✓</span>
          Enregistrer
        </button>
        <button className="btn-save-ghost" onClick={leave.exit}>
          Annuler
        </button>
      </div>
    </div>
  )
}
