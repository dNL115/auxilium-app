// Stuendlicher Job: schreibt ligen.json und je Liga eine Datei. Die App laedt nur diese Dateien und fragt poe.ninja nie selbst.
// Aufruf: node sammle.mjs <Zielordner> [Zwischenspeicher]
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { erstelleSammler, kuerzel } from './ninja.mjs'

const [ziel, ordner = '.zwischenspeicher'] = process.argv.slice(2)
if (!ziel) throw new Error('Aufruf: node sammle.mjs <Zielordner> [Zwischenspeicher]')
const projekt = process.env.GITHUB_REPOSITORY ?? 'dNL115/auxilium-app'
const sammler = erstelleSammler({ ordner, kennung: `auxilium-preise/1.0 (+https://github.com/${projekt})` })

// Erst alles holen, dann schreiben. Bricht der Lauf ab, bleibt die letzte veroeffentlichte Fassung stehen.
const ligen = await sammler.ligen()
const fertig = []
for (const { id } of ligen) {
  const stand = await sammler.liga(id)
  fertig.push(stand)
  console.log([`${id}: ${stand.zeilen.length} Preise`, ...stand.fehler].join(', '))
}
if (!fertig[0].zeilen.length) throw new Error('Die aktuelle Liga hat keine Preise')
await mkdir(ziel, { recursive: true })
await writeFile(join(ziel, 'ligen.json'), JSON.stringify(ligen))
for (const stand of fertig) await writeFile(join(ziel, `${kuerzel(stand.liga)}.json`), JSON.stringify(stand))
