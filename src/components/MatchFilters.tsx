import { useState, type ReactNode } from 'react'
import { today } from '../db'
import { addMatchRule, patchMatchRule, removeMatchRule, type Recipe } from '../recipe'
import {
  DEFAULT_LAST,
  DEFAULT_MIN_TIRS,
  isPct,
  MATCH_STATS,
  matchBound,
  minTirsOf,
  ruleText,
  ruleTitle,
  sameMeasure,
  sameSpan,
  STAT_LABEL,
  statUnit,
  type MatchCmp,
  type MatchMeasure,
  type MatchRule,
  type MatchSpan,
  type MatchStat,
} from '../matchConditions'
import { AnchoredBubble } from './AnchoredBubble'
import type { AxisAnchor } from './ZoneRadar'
import { FilterField, pillClass } from './FilterWindow'
import { SEG_BOX, segItem } from './ui'

/*
 * Stats de match dans la liste des joueurs (maquette 72) : réglages des conditions et du tri de match.
 *  - MatchBlock : bloc « Matchs · feuilles FFHB » de la fenêtre « Filtres » (écran 2a) : Compter, Sur, Garder ceux qui
 *    ont ≥ / ≤ / = N, « + Une autre condition de match », Trier par. Chaque choix s'applique tout de suite (même pastille
 *    que la phrase tapée dans « Demander »).
 *  - MatchRuleBubble : toucher une pastille de condition (ou du seuil de tirs) rouvre son réglage LÀ OÙ on a touché, fond
 *    flouté (écran 2b) : au moins / au plus / pile, le nombre, la période ; « Retirer » enlève la condition (comme le ×).
 * Calculs : src/matchConditions.ts ; recette : src/recipe.ts. Seulement des faits des feuilles, aucun jugement.
 */

/** Icônes de la maquette : barres (condition de match), tri (pastille grise). */
export const BarsIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M5 20V11M12 20V5M19 20v-6" />
  </svg>
)
export const SortIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 4v16M4.5 16.5 8 20l3.5-3.5" />
    <path d="M14 7h6M14 12h4.5M14 17h3" />
  </svg>
)

type SpanChoice = 'last1' | 'last3' | 'last5' | 'season' | 'since'
const SPAN_CHOICES: { value: SpanChoice; label: string }[] = [
  { value: 'last1', label: 'Dernier match' },
  { value: 'last3', label: '3 derniers' },
  { value: 'last5', label: '5 derniers' },
  { value: 'season', label: 'Saison' },
  { value: 'since', label: 'Depuis…' },
]
const spanChoice = (s: MatchSpan): SpanChoice | '' =>
  s.kind === 'season' ? 'season' : s.kind === 'since' ? 'since' : s.n === 1 ? 'last1' : s.n === 3 ? 'last3' : s.n === 5 ? 'last5' : ''
const choiceSpan = (c: SpanChoice, cur: MatchSpan): MatchSpan =>
  c === 'season'
    ? { kind: 'season' }
    : c === 'since'
      ? { kind: 'since', since: cur.kind === 'since' ? cur.since : `${today().slice(0, 7)}-01` }
      : { kind: 'last', n: c === 'last1' ? 1 : c === 'last3' ? DEFAULT_LAST : 5 }

const OPS: { value: MatchCmp; label: string; short: string }[] = [
  { value: 'gte', label: '≥ au moins', short: '≥' },
  { value: 'lte', label: '≤ au plus', short: '≤' },
  { value: 'eq', label: '= pile', short: '=' },
]

/** Pastilles à choix unique (Compter, Sur). */
function OnePills<V extends string>({ value, options, onChange, label }: { value: V | ''; options: { value: V; label: string }[]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} className={pillClass(value === o.value, true)} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Période : Dernier match, 3 derniers, 5 derniers, Saison, Depuis… (et sa date). */
function SpanPicker({ span, onChange }: { span: MatchSpan; onChange: (s: MatchSpan) => void }) {
  const c = spanChoice(span)
  return (
    <div className="flex flex-col gap-1.5">
      <OnePills<SpanChoice>
        label="Sur quels matchs"
        value={c}
        options={span.kind === 'last' && !c ? [{ value: 'last3', label: `${span.n} derniers` }, ...SPAN_CHOICES.filter((x) => x.value !== 'last3')] : SPAN_CHOICES}
        onChange={(v) => onChange(choiceSpan(v, span))}
      />
      {span.kind === 'since' && (
        <label className="flex items-center gap-2 text-xs">
          Depuis le
          <input
            type="date"
            className="field min-h-10 py-1 text-base sm:text-sm"
            max={today()}
            value={span.since}
            onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value <= today() && onChange({ kind: 'since', since: e.target.value })}
          />
        </label>
      )}
    </div>
  )
}

/** − N + (entier borné), le nombre en gros. */
function Stepper({ value, onChange, min = 0, max, unit, label, step = 1 }: { value: number; onChange: (n: number) => void; min?: number; max: number; unit: string; label: string; step?: number }) {
  const [text, setText] = useState(String(value))
  const shown = text === '' || Number(text) !== value ? (text === '' ? '' : String(value)) : text
  const set = (n: number) => {
    const v = Math.max(min, Math.min(max, Math.round(n)))
    setText(String(v))
    onChange(v)
  }
  const btn = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-panel-2 text-xl font-bold disabled:opacity-40'
  return (
    <div className="flex items-center gap-2.5" role="group" aria-label={label}>
      <button type="button" className={btn} aria-label="Moins" disabled={value <= min} onClick={() => set(value - step)}>
        −
      </button>
      <input
        className="field min-h-10 w-16 py-1 text-center font-cond text-[22px] font-extrabold tabular-nums text-marque-forte"
        inputMode="numeric"
        aria-label={label}
        value={shown}
        onChange={(e) => {
          setText(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value.trim() && Number.isInteger(n) && n >= min && n <= max) onChange(n)
        }}
      />
      <button type="button" className={btn} aria-label="Plus" disabled={value >= max} onClick={() => set(value + step)}>
        +
      </button>
      <span className="text-xs font-semibold text-muted">{unit}</span>
    </div>
  )
}

/** Sens du seuil : ≥ au moins, ≤ au plus, = pile. */
function OpSeg({ value, onChange, short = false }: { value: MatchCmp; onChange: (v: MatchCmp) => void; short?: boolean }) {
  return (
    <div className={`${SEG_BOX} text-xs`} role="group" aria-label="Au moins, au plus ou pile">
      {OPS.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} className={`min-h-9 px-2.5 ${segItem(value === o.value)}`} onClick={() => onChange(o.value)}>
          {short ? o.short : o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Bloc « Matchs · feuilles FFHB » de la fenêtre « Filtres » (écran 2a). `cur` : condition réglée (plusieurs : choisie en
 * tête) ; sans condition, toucher un chiffre la pose (seuil courant, dernier match ou saison) avec son tri.
 */
export function MatchBlock({ recipe, onChange }: { recipe: Recipe; onChange: (r: Recipe) => void }) {
  const rules = recipe.matchs ?? []
  const [cur, setCur] = useState(0)
  const i = Math.min(cur, Math.max(0, rules.length - 1))
  const m = rules[i]
  const set = (patch: Partial<MatchRule>) => onChange(patchMatchRule(recipe, i, patch))
  const sort = recipe.out.sort?.by === 'match' ? recipe.out : undefined
  // Tri : les chiffres des conditions posées, puis chaque chiffre sur la saison.
  const sortChoices: MatchMeasure[] = [...rules.map((x) => ({ stat: x.stat, span: x.span }))]
  for (const s of MATCH_STATS) if (!sortChoices.some((x) => x.stat === s && sameSpan(x.span, { kind: 'season' }))) sortChoices.push({ stat: s, span: { kind: 'season' } })
  if (sort?.match && !sortChoices.some((x) => sameMeasure(x, sort.match!))) sortChoices.unshift(sort.match)
  const uniq = sortChoices.filter((x, k) => sortChoices.findIndex((y) => sameMeasure(x, y)) === k)
  const sortIdx = sort?.match ? uniq.findIndex((x) => sameMeasure(x, sort.match!)) : -1
  return (
    <div className="flex flex-col gap-3 rounded-md border border-line px-2.5 py-3" data-filter="matchs">
      <div className="flex items-center gap-2">
        <BarsIcon className="h-4 w-4 text-marque-forte" />
        <span className="font-cond text-[17px] leading-none font-bold">Matchs · feuilles FFHB</span>
      </div>
      {rules.length > 1 && (
        <OnePills<string>
          label="Condition réglée"
          value={String(i)}
          options={rules.map((x, k) => ({ value: String(k), label: ruleText(x) }))}
          onChange={(v) => setCur(Number(v))}
        />
      )}
      <FilterField label="Compter" k="matchs-compter">
        <OnePills<MatchStat>
          label="Compter"
          value={m?.stat ?? ''}
          options={MATCH_STATS.map((s) => ({ value: s, label: STAT_LABEL[s] }))}
          onChange={(s) => (m ? set({ stat: s, ...(s === 'matchs' && m.span.kind === 'last' ? { span: { kind: 'season' } } : {}) }) : onChange(addMatchRule(recipe, s)))}
        />
      </FilterField>
      {m && (
        <>
          <FilterField label="Sur" k="matchs-sur">
            <SpanPicker span={m.span} onChange={(span) => set({ span })} />
          </FilterField>
          <FilterField label="Garder ceux qui ont" k="matchs-seuil">
            <div className="flex flex-wrap items-center gap-2">
              <OpSeg short value={m.op} onChange={(op) => set({ op })} />
              <Stepper key={`${i}-${m.stat}`} value={m.n} max={matchBound(m.stat)} unit={isPct(m.stat) ? statUnit(m.stat) : statUnit(m.stat, m.n)} label="Seuil" onChange={(n) => set({ n })} />
            </div>
            {m.stat === 'pct' && (
              <label className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                Calculé à partir de
                <input
                  className="field min-h-9 w-14 py-1 text-center text-base sm:text-xs"
                  inputMode="numeric"
                  aria-label="Tirs minimum pour un % au tir"
                  value={minTirsOf(m)}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    if (e.target.value.trim() && Number.isInteger(n) && n >= 0 && n <= 200) set({ minTirs: n })
                  }}
                />
                tirs sur la période
              </label>
            )}
          </FilterField>
          <div className="flex flex-wrap items-center gap-3">
            {rules.length < 6 && (
              <button
                type="button"
                className="min-h-9 text-xs font-bold text-marque-forte"
                onClick={() => {
                  const free = MATCH_STATS.find((s) => !rules.some((x) => x.stat === s)) ?? 'buts'
                  onChange(addMatchRule(recipe, free))
                  setCur(rules.length)
                }}
              >
                + Une autre condition de match
              </button>
            )}
            <button type="button" className="ml-auto min-h-9 text-[11px] font-bold text-muted underline" onClick={() => (onChange(removeMatchRule(recipe, i)), setCur(0))}>
              Retirer cette condition
            </button>
          </div>
        </>
      )}
      <FilterField label="Trier par" k="matchs-tri">
        <div className="flex items-stretch gap-2">
          <div className="relative min-w-0 flex-1">
            <select
              className={`field min-h-10 w-full appearance-none truncate py-1.5 pr-6 pl-2 text-base sm:text-xs ${sort ? 'border-accent font-bold' : ''}`}
              aria-label="Trier par une stat de match"
              value={String(sortIdx)}
              onChange={(e) => {
                const k = Number(e.target.value)
                const x: Recipe = structuredClone(recipe)
                if (k < 0) {
                  if (x.out.sort?.by === 'match') x.out = { type: 'list' }
                } else x.out = { type: 'list', sort: { by: 'match', dir: x.out.sort?.by === 'match' ? x.out.sort.dir : 'desc' }, match: uniq[k] }
                onChange(x)
              }}
            >
              <option value="-1">{recipe.out.sort && !sort ? 'Le tri choisi plus haut' : 'Pas de tri de match'}</option>
              {uniq.map((x, k) => (
                <option key={k} value={k}>
                  {ruleTitle(x)}
                </option>
              ))}
            </select>
            <svg viewBox="0 0 12 12" className="pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 opacity-70" aria-hidden>
              <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          {sort?.sort && (
            <div className={`${SEG_BOX} shrink-0 text-xs`} role="group" aria-label="Sens du tri">
              {(
                [
                  ['desc', '↓ plus'],
                  ['asc', '↑ moins'],
                ] as const
              ).map(([dir, label]) => (
                <button
                  key={dir}
                  type="button"
                  aria-pressed={sort.sort!.dir === dir}
                  className={`min-h-9 px-2.5 ${segItem(sort.sort!.dir === dir)}`}
                  onClick={() => onChange({ ...recipe, out: { ...recipe.out, sort: { by: 'match', dir } } })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </FilterField>
      <p className="text-[10px] text-muted">
        Faits des feuilles de match (7 m compris). « Dernier match » : le sien, date sur la carte. % au tir à partir de {DEFAULT_MIN_TIRS} tirs ; % d’arrêts estimé (≈) sur
        les matchs où il est le seul gardien avec des arrêts.
      </p>
    </div>
  )
}

/**
 * Réglage d'une condition de match, accroché à la pastille touchée, fond flouté (écran 2b) : au moins / au plus / pile, le
 * nombre, la période ; % au tir : le seuil de tirs. « Retirer » enlève la condition (comme le ×) ; « OK » ferme.
 */
export function MatchRuleBubble({ at, recipe, index, onChange, onClose }: { at: AxisAnchor; recipe: Recipe; index: number; onChange: (r: Recipe) => void; onClose: () => void }) {
  const m = recipe.matchs?.[index]
  if (!m) return null
  const set = (patch: Partial<MatchRule>) => onChange(patchMatchRule(recipe, index, patch))
  const footer: ReactNode = (
    <div className="mt-3 flex items-center justify-between">
      <button type="button" className="min-h-10 text-xs font-semibold text-muted underline" onClick={() => (onChange(removeMatchRule(recipe, index)), onClose())}>
        Retirer
      </button>
      <button type="button" className="btn-primary min-h-10 px-5 text-sm" onClick={onClose}>
        OK
      </button>
    </div>
  )
  return (
    <AnchoredBubble at={at} label={`Réglage : ${ruleText(m)}`} title={ruleTitle(m)} onClose={onClose}>
      <div className="mt-2 flex flex-col gap-2.5">
        <OpSeg value={m.op} onChange={(op) => set({ op })} />
        <Stepper key={m.stat} value={m.n} max={matchBound(m.stat)} unit={isPct(m.stat) ? statUnit(m.stat) : statUnit(m.stat, m.n)} label="Seuil" onChange={(n) => set({ n })} />
        <div className="text-[10px] font-bold tracking-wider text-muted uppercase">Sur</div>
        <SpanPicker span={m.span} onChange={(span) => set({ span })} />
        {m.stat === 'pct' && (
          <>
            <div className="text-[10px] font-bold tracking-wider text-muted uppercase">Tirs minimum sur la période</div>
            <Stepper value={minTirsOf(m)} max={200} unit="tirs" label="Tirs minimum" onChange={(n) => set({ minTirs: n })} />
          </>
        )}
      </div>
      {footer}
    </AnchoredBubble>
  )
}
