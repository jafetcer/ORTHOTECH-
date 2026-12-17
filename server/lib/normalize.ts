/**
 * Normalización de texto y expansión de sinónimos para la búsqueda del catálogo.
 *
 * El personal clínico y de almacén escribe los nombres de forma variable
 * ("tornillo cortical 3,5 x 20", "TORNILLO CORTICAL 3.5X20MM", "screw cortical").
 * Para que la búsqueda sea confiable normalizamos ambos lados (consulta y catálogo)
 * y expandimos términos ES/EN equivalentes.
 */

const SYNONYMS: Record<string, string[]> = {
  tornillo: ["screw"],
  screw: ["tornillo"],
  tornillos: ["screw"],
  placa: ["plate"],
  plates: ["placa"],
  plate: ["placa"],
  placas: ["plate"],
  clavo: ["nail", "rod"],
  clavos: ["nail", "rod"],
  nail: ["clavo"],
  rod: ["clavo", "varilla"],
  varilla: ["rod", "nail"],
  alambre: ["wire"],
  wire: ["alambre"],
  aguja: ["pin", "wire"],
  agujas: ["pin", "wire"],
  pin: ["aguja", "wire"],
  k: ["kirchner", "kirschner"],
  guia: ["guide"],
  guide: ["guia"],
  tuerca: ["nut"],
  nut: ["tuerca"],
  arandela: ["washer"],
  washer: ["arandela"],
  broca: ["drill", "bit"],
  drill: ["broca"],
  fresa: ["reamer", "bur"],
  reamer: ["fresa"],
  motor: ["power", "driver"],
  power: ["motor"],
  caja: ["box", "case"],
  box: ["caja"],
  estuche: ["case", "box"],
  case: ["estuche", "caja"],
  mango: ["handle"],
  handle: ["mango"],
  soporte: ["holder", "support"],
  holder: ["soporte"],
  abrazadera: ["clamp"],
  clamp: ["abrazadera"],
  barra: ["bar", "rod"],
  bar: ["barra"],
  conexion: ["connector", "coupling"],
  connector: ["conexion"],
  gancho: ["hook"],
  hook: ["gancho"],
  cemento: ["cement"],
  cement: ["cemento"],
  malla: ["mesh"],
  mesh: ["malla"],
  tapa: ["cap"],
  cap: ["tapa"],
  casete: ["cassette", "module"],
  modulo: ["module"],
  adaptador: ["adapter"],
  adapter: ["adaptador"],
  destornillador: ["screwdriver", "driver"],
  screwdriver: ["destornillador"],
  llave: ["wrench", "key"],
  wrench: ["llave"],
  instrumental: ["instrument", "set"],
  instrument: ["instrumental"],
  set: ["instrumental", "kit"],
  kit: ["set"],
  cortical: ["cortical"],
  esponjosa: ["cancellous", "spongious", "spongy", "spongiosa"],
  cancellous: ["esponjosa", "spongiosa"],
  spongiosa: ["esponjosa", "cancellous"],
  spongious: ["esponjosa"],
  spongy: ["esponjosa"],
  bloqueo: ["locking"],
  locking: ["bloqueo"],
  compresion: ["compression"],
  compression: ["compresion"],
  canulado: ["cannulated"],
  cannulated: ["canulado"],
  rosca: ["thread"],
  thread: ["rosca"],
  cabeza: ["head"],
  head: ["cabeza"],
  distal: ["distal"],
  proximal: ["proximal"],
  autoenroscable: ["selftapping", "self-tapping"],
  longitudinal: ["longitudinal"],
  // abreviaturas y términos de sala de cirugía
  lcp: ["compresion", "bloqueada", "locking"],
  dcp: ["compresion"],
  lcpdcp: ["compresion"],
  agujero: ["orificio", "hole", "h"],
  agujeros: ["orificios", "holes", "h"],
  orificio: ["agujero", "hole"],
  orificios: ["agujeros", "holes"],
  hole: ["orificio"],
  holes: ["orificios"],
  hueso: ["bone"],
  bone: ["hueso"],
  femur: ["femoral", "femur"],
  femoral: ["femur"],
  tibia: ["tibial"],
  tibial: ["tibia"],
  humero: ["humerus"],
  humerus: ["humero"],
  radio: ["radius", "radial"],
  cubito: ["ulna"],
  tobillo: ["ankle"],
  ankle: ["tobillo"],
  mano: ["hand"],
  muneca: ["wrist"],
  columna: ["spine", "spinal"],
  spine: ["columna"],
  vertebral: ["spine"],
  laminar: ["hook"],
  herbida: ["titanio", "titanium"],
  titanio: ["titanium", "ti"],
  titanium: ["titanio"],
  acero: ["steel"],
  aceroinox: ["stainless"],
  aceroinoxidable: ["stainless"],
  steel: ["acero"],
  alfa: ["locking", "dynamic"],
  dinamica: ["dynamic"],
  kirschner: ["k"],
  kirchner: ["k"],
  schanz: ["shanz", "schans"],
  shanz: ["schanz"],
  schans: ["schanz"],
  estandar: ["standard"],
  standard: ["estandar"],
  largo: ["long"],
  corto: ["short"],
  nuevo: ["new"],
  izquierdo: ["left"],
  derecho: ["right"],
  revolver: ["revolving"],
  politrauma: ["reconstruction"],
  femurproximal: ["proximal", "femoral"],
};

/** Normaliza texto: minúsculas, sin acentos, separadores de medida unificados. */
export function normalizeText(input: string): string {
  let s = (input ?? "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // separador de medida: 3.5x20 / 3.5*20 / 3.5×20  →  3.5 x 20
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, "$1 x ")
    // coma decimal europea
    .replace(/(\d),(\d)/g, "$1.$2")
    // unidades pegadas a números
    .replace(/(\d)\s*(mm|cm|ml|gr?|º|°)\b/g, "$1")
    // separadores varios
    .replace(/[^a-z0-9.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = s.replace(/(\d)\s*x\s*(?=\d)/g, "$1 x ");
  return s;
}

/** Devuelve la lista de tokens normalizados de una consulta, sin conectores. */
export function tokenizeQuery(q: string): string[] {
  return normalizeText(q)
    .split(/\s+/)
    .filter(t => t && t !== "x" && t !== "-");
}

/** Variantes (incluye el propio término y sinónimos ES/EN) para un token de consulta. */
export function tokenVariants(token: string): string[] {
  const out = new Set<string>([token]);
  for (const v of SYNONYMS[token] ?? []) out.add(v);
  // singular / plural aproximado
  if (token.length > 3 && token.endsWith("s")) {
    const sing = token.slice(0, -1);
    out.add(sing);
    for (const v of SYNONYMS[sing] ?? []) out.add(v);
  } else if (token.length > 3) {
    out.add(`${token}s`);
  }
  // "selftapping" ↔ "self-tapping" (normalizado sin guion)
  out.add(token.replace(/-/g, ""));
  return Array.from(out).filter(Boolean);
}

/** Texto indexable de un producto para búsqueda LIKE. */
export function buildSearchText(parts: Array<string | null | undefined>): string {
  return normalizeText(parts.filter(Boolean).join(" | ")).slice(0, 900);
}
