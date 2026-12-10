import type { CatalogItem } from './types'

/**
 * Standardkatalog für Psychologische Psychotherapeut:innen nach GOP.
 * Die GOP verweist auf die GOÄ-Abschnitte B und G (§ 1 Abs. 2 GOP).
 * Punktzahlen nach GOÄ-Gebührenverzeichnis, abgeglichen mit
 *   - Hallesche, „Gebührenordnung für Psychotherapeuten“ (Punkte und Euro-Beträge),
 *   - IWW „Psychiatrische Leistungen der GOÄ“ (801–817, 849).
 * Faktor = Regelhöchstsatz (Schwellenwert): 2,3 persönliche Leistungen,
 * 1,8 Testverfahren (855–857) und Nr. 2/56, Zuschläge A–D nicht steigerbar (1,0).
 * Texte sind gekürzt; maßgeblich ist die amtliche Leistungslegende.
 */
type Entry = [code: string, text: string, points: number | null, factor: string | null, fixedCents?: number]

const entries: Entry[] = [
  // Abschnitt B: Grundleistungen und allgemeine Leistungen
  ['1', 'Beratung, auch telefonisch', 80, '2.3'],
  ['2', 'Ausstellung von Wiederholungsrezepten, Überweisungen, Befundübermittlung durch Praxispersonal', 30, '1.8'],
  ['3', 'Eingehende Beratung (mind. 10 Min.), nur als einzige Leistung', 150, '2.3'],
  ['4', 'Fremdanamnese und/oder Unterweisung und Führung der Bezugsperson(en)', 220, '2.3'],
  ['15', 'Einleitung und Koordination flankierender therapeutischer und sozialer Maßnahmen bei chronisch Kranken', 300, '2.3'],
  ['20', 'Beratungsgespräch in Gruppen chronisch Kranker, je Teilnehmer (mind. 50 Min.)', 120, '2.3'],
  ['34', 'Erörterung der Auswirkungen einer Krankheit auf die Lebensgestaltung (mind. 20 Min.)', 300, '2.3'],
  ['55', 'Begleitung eines Patienten zur stationären Einweisung', 500, '2.3'],
  ['56', 'Verweilen ohne Unterbrechung aus medizinischen Gründen, je angefangene halbe Stunde', 180, '1.8'],
  ['60', 'Konsiliarische Erörterung zwischen zwei oder mehr Therapeuten, je Teilnehmer', 120, '2.3'],
  ['70', 'Kurze Bescheinigung oder kurzes Zeugnis', 40, '2.3'],
  ['75', 'Ausführlicher schriftlicher Krankheits- und Befundbericht', 130, '2.3'],
  ['80', 'Schriftliche gutachtliche Äußerung', 300, '2.3'],
  ['85', 'Schriftliche gutachtliche Äußerung mit außergewöhnlich hohem Aufwand, je angefangene Stunde', 500, '2.3'],
  ['95', 'Schreibgebühr, je angefangene DIN-A4-Seite', null, null, 350],
  ['96', 'Schreibgebühr, je Kopie', null, null, 17],
  ['A', 'Zuschlag für Leistungen außerhalb der Sprechstunde', 70, '1.0'],
  ['B', 'Zuschlag für Leistungen zwischen 20 und 22 Uhr oder 6 und 8 Uhr außerhalb der Sprechstunde', 180, '1.0'],
  ['C', 'Zuschlag für Leistungen zwischen 22 und 6 Uhr', 320, '1.0'],
  ['D', 'Zuschlag für Leistungen an Samstagen, Sonn- oder Feiertagen', 220, '1.0'],
  // Abschnitt G: Neurologie, Psychiatrie und Psychotherapie
  ['801', 'Erhebung eines aktuellen psychischen Befundes', 250, '2.3'],
  ['804', 'Behandlung durch eingehendes therapeutisches Gespräch', 150, '2.3'],
  ['806', 'Behandlung durch gezielte Exploration und eingehendes therapeutisches Gespräch (mind. 20 Min.)', 250, '2.3'],
  ['807', 'Erhebung einer biographischen Anamnese bei Kindern oder Jugendlichen unter Einschaltung der Bezugspersonen', 400, '2.3'],
  ['808', 'Einleitung oder Verlängerung der tiefenpsychologisch fundierten oder analytischen Psychotherapie (Antrag)', 400, '2.3'],
  ['812', 'Notfallbehandlung bei akuter Dekompensation oder Suizidversuch', 500, '2.3'],
  ['817', 'Eingehende Beratung der Bezugsperson(en) psychisch gestörter Kinder oder Jugendlicher', 180, '2.3'],
  ['835', 'Einmalige, nicht berichtende Fremdanamnese über einen psychisch Kranken oder verhaltensgestörtes Kind', 64, '2.3'],
  ['845', 'Behandlung einer Einzelperson durch Hypnose', 150, '2.3'],
  ['846', 'Übende Verfahren (z. B. Autogenes Training), Einzelbehandlung (mind. 20 Min.)', 150, '2.3'],
  ['847', 'Übende Verfahren in Gruppen (höchstens 12 Teilnehmer), je Teilnehmer (mind. 20 Min.)', 45, '2.3'],
  ['849', 'Psychotherapeutische Behandlung bei psychoreaktiven, psychosomatischen oder neurotischen Störungen (mind. 20 Min.)', 230, '2.3'],
  ['855', 'Anwendung und Auswertung projektiver Testverfahren mit schriftlicher Aufzeichnung, insgesamt', 722, '1.8'],
  ['856', 'Anwendung und Auswertung standardisierter Intelligenz- und Entwicklungstests mit schriftlicher Aufzeichnung, insgesamt', 361, '1.8'],
  ['857', 'Anwendung und Auswertung orientierender Testuntersuchungen, insgesamt', 116, '1.8'],
  ['860', 'Erhebung einer biographischen Anamnese mit schriftlicher Aufzeichnung zur Indikationsstellung', 920, '2.3'],
  ['861', 'Tiefenpsychologisch fundierte Psychotherapie, Einzelbehandlung (mind. 50 Min.)', 690, '2.3'],
  ['862', 'Tiefenpsychologisch fundierte Psychotherapie, Gruppenbehandlung (höchstens 8 Teilnehmer), je Teilnehmer (mind. 100 Min.)', 345, '2.3'],
  ['863', 'Analytische Psychotherapie, Einzelbehandlung (mind. 50 Min.)', 690, '2.3'],
  ['864', 'Analytische Psychotherapie, Gruppenbehandlung (höchstens 8 Teilnehmer), je Teilnehmer (mind. 100 Min.)', 345, '2.3'],
  ['870', 'Verhaltenstherapie, Einzelbehandlung (mind. 50 Min., ggf. Unterteilung in zwei Einheiten von mind. 25 Min.)', 750, '2.3'],
  ['871', 'Verhaltenstherapie, Gruppenbehandlung (höchstens 8 Teilnehmer), je Teilnehmer (mind. 50 Min.)', 150, '2.3']
]

export const standardCatalog: Omit<CatalogItem, 'id'>[] = entries.map(([code, text, points, factor, fixed]) => ({
  code,
  schedule: 'GOP',
  text,
  points,
  defaultFactor: factor,
  fixedCents: fixed ?? null
}))

/** Version des Standardkatalogs. Erhöhen, wenn neue Ziffern dazukommen, damit bestehende Datenbanken sie ergänzen. */
export const STANDARD_CATALOG_VERSION = 1

/** Katalog als CSV im Importformat (Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis). */
export function catalogToCsv(items: Omit<CatalogItem, 'id'>[]): string {
  const rows = items.map((c) => [
    c.code, c.schedule, c.text, c.points ?? '', c.defaultFactor?.replace('.', ',') ?? '',
    c.fixedCents == null ? '' : (c.fixedCents / 100).toFixed(2).replace('.', ',')
  ].join(';'))
  return ['Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis', ...rows].join('\n') + '\n'
}
