// Snow Globe's words in five languages. They are drawn with the app's pixel font (src/pixfont.ts), which has accents.

export const LANGS = ["en", "fr", "es", "de", "it"] as const;
export type Lang = (typeof LANGS)[number];

const T: Record<string, [string, string, string, string, string]> = {
  christmas: ["MERRY CHRISTMAS", "JOYEUX NOËL", "FELIZ NAVIDAD", "FROHE WEIHNACHTEN", "BUON NATALE"],
  newyear: ["HAPPY NEW YEAR", "BONNE ANNÉE", "FELIZ AÑO NUEVO", "FROHES NEUES JAHR", "BUON ANNO"],
  holidays: ["HAPPY HOLIDAYS", "BONNES FÊTES", "FELICES FIESTAS", "FROHE FESTTAGE", "BUONE FESTE"],
  hint_wheel: ["Turn the wheel: shake", "Molette : secouer", "Rueda: agitar", "Rad drehen: schütteln", "Rotella: agitare"],
  hint_ok: ["OK: next scene", "OK : scène suivante", "OK: otra escena", "OK: nächste Szene", "OK: scena seguente"],
  hint_start: ["START: snow  Hold: clear", "START : neige  Long : effacer", "START: nieve  Largo: borrar", "START: Schnee  Lang: leeren", "START: neve  Lungo: pulisci"],
  chalet: ["The chalet", "Le chalet", "El chalé", "Die Hütte", "Lo chalet"],
  tree: ["The Christmas tree", "Le sapin de Noël", "El árbol de Navidad", "Der Weihnachtsbaum", "L'albero di Natale"],
  village: ["The village", "Le village", "El pueblo", "Das Dorf", "Il villaggio"],
  forest: ["The forest", "La forêt", "El bosque", "Der Wald", "Il bosco"],
  snowing_in: ["It's snowing in {p}", "Il neige à {p}", "Nieva en {p}", "Es schneit in {p}", "Nevica a {p}"],
  snowing_out: ["It's snowing outside", "Il neige dehors", "Está nevando fuera", "Draußen schneit es", "Fuori nevica"],
  no_snow_in: ["No snow in {p}", "Pas de neige à {p}", "No nieva en {p}", "Kein Schnee in {p}", "Niente neve a {p}"],
  no_snow_out: ["No snow outside", "Pas de neige dehors", "No nieva fuera", "Draußen kein Schnee", "Fuori non nevica"],
  offline: ["Weather offline", "Météo indisponible", "Tiempo no disponible", "Wetter nicht verfügbar", "Meteo non disponibile"],
  cleared: ["Snow cleared", "Neige effacée", "Nieve borrada", "Schnee geleert", "Neve pulita"],
};

export function tr(key: string, lang: Lang, place = ""): string {
  const row = T[key];
  if (!row) return key;
  return (row[LANGS.indexOf(lang)] || row[0]).replace("{p}", place);
}

/** Every text in every language (the tests check that each fits the screen). */
export function allTexts(): string[] {
  const out: string[] = [];
  for (const k in T) for (const s of T[k]) out.push(s);
  return out;
}
