// Holt die Preise von poe.ninja. Laeuft nur im stuendlichen Job (sammle.mjs), nie in der App. Regeln: https://poe.ninja/docs/api
// Nur die freigegebenen Economy-Endpunkte, nacheinander, mit Zwischenspeicher und ETag.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const PAUSE = 250
/** Danach hoert der ganze Lauf auf: Die Seite sperrt oder ist nicht da. */
export class Abbruch extends Error {}

export const GRUPPEN = {
  Currency: ['Währung', 'exchange'], Ritual: ['Omen', 'exchange'], Essences: ['Essenzen', 'exchange'], Runes: ['Runen', 'exchange'],
  SoulCores: ['Soul Cores', 'exchange'], Idols: ['Idole', 'exchange'], Breach: ['Katalysatoren', 'exchange'],
  Delirium: ['Flüssige Emotionen', 'exchange'], Abyss: ['Abyss-Knochen', 'exchange'], Expedition: ['Expedition', 'exchange'],
  Verisium: ['Verisium', 'exchange'], Forgemarks: ['Forgemarks', 'exchange'], Fragments: ['Fragmente', 'exchange'],
  UncutGems: ['Ungeschliffene Gems', 'exchange'], LineageSupportGems: ['Lineage-Supports', 'exchange'],
  UniqueWeapons: ['Unique-Waffen', 'stash'], UniqueArmours: ['Unique-Rüstung', 'stash'], UniqueAccessories: ['Unique-Schmuck', 'stash'],
  UniqueFlasks: ['Unique-Flasks', 'stash'], UniqueCharms: ['Unique-Charms', 'stash'], UniqueJewels: ['Unique-Jewels', 'stash'],
  UniqueSanctumRelics: ['Unique-Relikte', 'stash'], UniqueTablets: ['Unique-Tablets', 'stash'], PrecursorTablets: ['Tablets', 'stash'],
}

const zahl = (w) => (typeof w === 'number' && Number.isFinite(w) ? w : undefined)

/** Rechnet eine Antwort in einheitliche Zeilen um. Kurse gelten je Antwort. */
export function leseAntwort(gruppe, antwort) {
  const { core, lines } = antwort ?? {}
  // Gruppen ohne Angebote kommen ohne Kurse.
  if (Array.isArray(lines) && !lines.length) return { zeilen: [], kurse: {} }
  if (!Array.isArray(lines) || typeof core?.primary !== 'string' || typeof core.rates !== 'object') throw new Error('unerwartetes Format')
  const kurs = (id) => (id === core.primary ? 1 : zahl(core.rates[id]))
  const namen = new Map([...(antwort.items ?? []), ...(core.items ?? [])].map((i) => [i.id, i.name]))
  const zeilen = lines.flatMap((l) => {
    const name = l.name ?? namen.get(l.id)
    const wert = zahl(l.primaryValue)
    if (!name || wert === undefined) return []
    const verlauf = l.sparkline ?? l.sparkLine
    const inWaehrung = (id) => (kurs(id) === undefined ? undefined : wert * kurs(id))
    return [{
      id: `${gruppe}:${l.id}`, name, gruppe, unique: gruppe.startsWith('Unique'), basis: l.baseType, variante: l.variant ?? undefined,
      korrupt: l.corrupted || undefined, divine: inWaehrung('divine'), exalted: inWaehrung('exalted'), chaos: inWaehrung('chaos'),
      angebote: zahl(l.listingCount), volumen: zahl(l.volumePrimaryValue) !== undefined && kurs('divine') !== undefined ? l.volumePrimaryValue * kurs('divine') : undefined,
      trend: zahl(verlauf?.totalChange), verlauf: (verlauf?.data ?? []).map((w) => zahl(w) ?? null),
    }]
  })
  const jeDivine = (id) => (kurs(id) !== undefined && kurs('divine') ? kurs(id) / kurs('divine') : undefined)
  return { zeilen, kurse: { exalted: jeDivine('exalted'), chaos: jeDivine('chaos') } }
}

/** Dateiname einer Liga, in der Preisdatei und im Zwischenspeicher der App gleich. */
export const kuerzel = (liga) => liga.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** Fasst die Antworten einer Liga zusammen: Preisgruppe und rohe Antwort, null fuer eine leere Gruppe. Eine unlesbare Gruppe fehlt und steht in `fehler`. */
export function baueLiga(liga, antworten, stand) {
  const zeilen = []
  const fehler = []
  let kurse = {}
  for (const [typ, antwort] of Object.entries(antworten)) {
    if (!antwort) continue
    try {
      const gelesen = leseAntwort(typ, antwort)
      zeilen.push(...gelesen.zeilen)
      if (typ === 'Currency') kurse = gelesen.kurse
    } catch (f) {
      fehler.push(`${GRUPPEN[typ][0]}: ${f.message}`)
    }
  }
  return { liga, stand, gruppen: Object.fromEntries(Object.entries(GRUPPEN).map(([k, [n]]) => [k, n])), kurse, zeilen, fehler }
}

export function erstelleSammler({ ordner, kennung, basis = 'https://poe.ninja/poe2/api/economy', holen = fetch, uhr = Date.now, pause = PAUSE }) {
  /** Fragt mit dem ETag vom letzten Lauf nach. Unveraendertes schickt poe.ninja dann nicht noch einmal. */
  async function hole(pfad, datei) {
    const merker = join(ordner, datei)
    const alt = await readFile(merker, 'utf8').then(JSON.parse, () => undefined)
    let antwort
    try {
      antwort = await holen(`${basis}/${pfad}`, { headers: { 'User-Agent': kennung, ...(alt?.etag ? { 'If-None-Match': alt.etag } : {}) }, signal: AbortSignal.timeout(20_000) })
    } catch (fehler) {
      throw new Abbruch(`poe.ninja ist nicht erreichbar: ${fehler.message}`)
    }
    await new Promise((r) => setTimeout(r, pause))
    if (antwort.status === 304 && alt) return alt.inhalt
    if (antwort.status === 404) return null
    if (!antwort.ok) throw new Abbruch(`poe.ninja antwortet mit Fehler ${antwort.status}`)
    const inhalt = await antwort.json()
    await mkdir(ordner, { recursive: true })
    await writeFile(merker, JSON.stringify({ etag: antwort.headers.get('etag') ?? undefined, inhalt }))
    return inhalt
  }

  return {
    async ligen() {
      const liste = await hole('leagues', 'ligen.json')
      if (!Array.isArray(liste)) throw new Error('Ligen: unerwartetes Format')
      const ligen = liste.filter((l) => typeof l?.id === 'string').map((l) => ({ id: l.id, name: String(l.name ?? l.id) }))
      if (!ligen.length) throw new Error('poe.ninja kennt gerade keine Liga')
      return ligen
    },
    async liga(liga) {
      const antworten = {}
      for (const [typ, [, art]] of Object.entries(GRUPPEN)) {
        const pfad = `${art === 'exchange' ? 'exchange/current/overview' : 'stash/current/item/overview'}?league=${encodeURIComponent(liga)}&type=${typ}`
        antworten[typ] = await hole(pfad, `${kuerzel(liga)}-${typ}.json`)
      }
      return baueLiga(liga, antworten, uhr())
    },
  }
}
