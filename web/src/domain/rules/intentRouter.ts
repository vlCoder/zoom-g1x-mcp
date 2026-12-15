export const WRITABLE_SLOT_MIN = 10
export const WRITABLE_SLOT_MAX = 59

export const OFFLINE_HELP_MESSAGE =
  "Comando não reconhecido — nenhuma alteração foi gravada no slot ativo. " +
  "Comandos disponíveis: apagar/limpar (ex.: 'apague os slots 10 ao 14'), " +
  "copiar (ex.: 'copie o slot 17 para o 12'), mover ('mova o slot 17 para o 20'), " +
  "trocar ('troque o slot 12 com o 17'), renomear ('renomeie o slot 17 para BLINK 182') " +
  "ou criar timbre (ex.: 'crie um timbre estilo Smashing Pumpkins Siamese Dream')."

export type SlotManagementIntent =
  | { operation: 'clear'; slots: number[] }
  | { operation: 'copy'; sourceSlot: number; targetSlots: number[] }
  | { operation: 'move'; sourceSlot: number; targetSlot: number }
  | { operation: 'swap'; slotA: number; slotB: number }
  | { operation: 'rename'; slot: number; newName: string }

/**
 * Extracts slot numbers from natural-language Portuguese/English prompts,
 * expanding ranges like "10 ao 14", "10 a 14", "10 até 14", "12-15".
 */
export function extractSlotNumbers(text: string): number[] {
  const slots: number[] = []
  const consumedSpans: Array<[number, number]> = []

  const rangeRegex = /\b(\d{1,2})\s*(?:-|ao|até|ate|a)\s*(\d{1,2})\b/gi
  for (const match of text.matchAll(rangeRegex)) {
    const start = Number.parseInt(match[1], 10)
    const end = Number.parseInt(match[2], 10)
    const step = start <= end ? 1 : -1
    for (let current = start; step > 0 ? current <= end : current >= end; current += step) {
      slots.push(current)
    }
    const idx = match.index ?? 0
    consumedSpans.push([idx, idx + match[0].length])
  }

  const singleRegex = /\b(\d{1,2})\b/g
  for (const match of text.matchAll(singleRegex)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const isConsumed = consumedSpans.some(([s, e]) => s <= start && end <= e)
    if (!isConsumed) {
      slots.push(Number.parseInt(match[1], 10))
    }
  }

  return Array.from(new Set(slots))
}

/**
 * Extracts explicit target slots from tone-generation prompts (singular or plural):
 * e.g. "slot 10", "no slot 10", "slots 10 e 11", "nos slots 10, 11", "banco 10", "grave no 10".
 * Returns empty array when no slot is explicitly mentioned (caller must use activeSlot, never 50).
 */
export function extractTargetSlotsFromPrompt(prompt: string): number[] {
  const slots: number[] = []
  const clauseRegex =
    /\b(?:nos?\s+)?(?:slots?|bancos?)\s+(\d{1,2}(?:\s*(?:,|e|ao|até|ate|a|-)\s*\d{1,2})*)/gi

  for (const match of prompt.matchAll(clauseRegex)) {
    const segment = match[1]
    slots.push(...extractSlotNumbers(segment))
  }

  if (slots.length === 0) {
    const shortRegex =
      /\b(?:grave|gravar|salve|salvar|coloque|aplique)\s+(?:no|nos|em)\s+(\d{1,2}(?:\s*(?:,|e)\s*\d{1,2})*)\b/gi
    for (const match of prompt.matchAll(shortRegex)) {
      slots.push(...extractSlotNumbers(match[1]))
    }
  }

  return Array.from(new Set(slots))
}

/**
 * Validates that every slot is within the writable Zoom G1X Four user bank (10..59).
 * Throws a clear Portuguese error if factory slots (0..9) or out-of-range slots are targeted.
 */
export function validateWritableSlots(slots: readonly number[]): void {
  const factorySlots = slots.filter((s) => s >= 0 && s < WRITABLE_SLOT_MIN)
  if (factorySlots.length > 0) {
    throw new Error(
      `Slots de fábrica (${factorySlots.join(', ')}) são protegidos contra gravação (0..9). Use slots de usuário entre 10 e 59.`,
    )
  }
  const outOfRange = slots.filter((s) => s < 0 || s > WRITABLE_SLOT_MAX)
  if (outOfRange.length > 0) {
    throw new Error(
      `Slot(s) fora do intervalo suportado (${outOfRange.join(', ')}). A Zoom G1X Four aceita slots de 10 a 59.`,
    )
  }
}

/**
 * Priority 1 — Natural-language slot CRUD intent parser (mirrors `src/application/intent_router.py`).
 */
export function parseSlotManagementIntent(prompt: string): SlotManagementIntent | null {
  const stripped = prompt.trim()
  const lower = stripped.toLowerCase()

  const renameMatch =
    /(?:renomei[ae]|renomear|mude\s+o\s+nome\s+d[eo]|rename)\s+(?:o\s+)?(?:slot\s+)?(\d{1,2})\s+(?:para|como|to)\s+["']?(.+?)["']?\s*$/i.exec(
      stripped,
    )
  if (renameMatch) {
    return {
      operation: 'rename',
      slot: Number.parseInt(renameMatch[1], 10),
      newName: renameMatch[2].trim(),
    }
  }

  if (/\b(troque|trocar|inverta|inverter|swap)\b/i.test(lower)) {
    const nums = extractSlotNumbers(lower)
    if (nums.length >= 2) {
      return { operation: 'swap', slotA: nums[0], slotB: nums[1] }
    }
  }

  if (/\b(mova|mover|move)\b/i.test(lower)) {
    const nums = extractSlotNumbers(lower)
    if (nums.length >= 2) {
      return { operation: 'move', sourceSlot: nums[0], targetSlot: nums[1] }
    }
  }

  if (
    /\b(copie|copiar|duplique|duplicar|clone|clonar|copy)\b|(?:grave|grava|salvar|salve|coloque|bote)\s+(?:o\s+que\s+(?:está|esta)\s+no\s+)?slot/i.test(
      lower,
    )
  ) {
    const nums = extractSlotNumbers(lower)
    if (nums.length >= 2) {
      return {
        operation: 'copy',
        sourceSlot: nums[0],
        targetSlots: nums.slice(1),
      }
    }
  }

  if (
    /\b(apague|apagar|limpe|limpar|zere|zerar|delete|clear|esvazie|esvaziar)\b/i.test(
      lower,
    )
  ) {
    const nums = extractSlotNumbers(lower)
    if (nums.length > 0) {
      return { operation: 'clear', slots: nums }
    }
  }

  return null
}

/**
 * Priority 2 — Returns true only when the prompt explicitly asks for tone engineering
 * (band, song, or guitar effect/parameter adjustment). Prevents destructive fallback.
 */
export function isExplicitTonePrompt(prompt: string): boolean {
  return /\b(foo|fighters|monkey|wrench|everlong|siamese|pumpkins|muff|blink|yellowcard|ocean|nirvana|metallica|oasis|deftones|pearl|samiam|grunge|punk|metal|hardcore|rock|indie|shoegaze|sertanejo|country|blues|jazz|pop|90s|estilo|banda|música|musica|timbre|tone|ganho|gain|fuzz|drive|overdrive|distortion|distorção|distorcao|delay|chorus|reverb|clean|limpo|crunch|solo|riff|amp|amplificador|jcm800|marshall|rectifier|equalizador|eq|geq|bandas|pedal|knob|grave|graves|agudo|agudos|médio|medio|médios|medios)\b/i.test(
    prompt,
  )
}

const NAME_STOPWORDS = new Set([
  'crie',
  'criar',
  'faca',
  'faz',
  'gera',
  'gerar',
  'gere',
  'monte',
  'montar',
  'quero',
  'um',
  'uma',
  'o',
  'a',
  'os',
  'as',
  'de',
  'do',
  'da',
  'dos',
  'das',
  'no',
  'na',
  'nos',
  'nas',
  'para',
  'pro',
  'pra',
  'em',
  'com',
  'por',
  'ao',
  'igual',
  'estilo',
  'tipo',
  'parecido',
  'inspirado',
  'timbre',
  'tone',
  'som',
  'patch',
  'preset',
  'guitarra',
  'musica',
  'song',
  'faixa',
  'album',
  'disco',
  'banda',
  'artista',
  'slot',
  'novo',
  'nova',
])

export type OfflineToneArchetype =
  | 'FOO_FIGHTERS'
  | 'SIAMESE_FUZZ'
  | 'CLEAN_INDIE'
  | 'HIGH_GAIN_METAL'
  | 'PUNK_RECTI'
  | 'ALT_ROCK_MS800'

/**
 * Derives a clean 10-character uppercase ASCII patch name from the artist/song in the prompt.
 */
export function derivePatchNameFromPrompt(
  prompt: string,
  fallback = 'CUSTOM TNE',
): string {
  const ascii = prompt
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, ' ')
  const tokens = ascii.match(/[A-Za-z0-9]+/g) ?? []
  const meaningful = tokens
    .filter((tok) => !NAME_STOPWORDS.has(tok.toLowerCase()) && !/^\d+$/.test(tok))
    .map((tok) => tok.toUpperCase())
  const base = meaningful.length > 0 ? meaningful.join(' ') : fallback
  return base.slice(0, 10).padEnd(10, ' ')
}

/**
 * Classifies an explicit tone prompt into a calibrated Zoom G1X Four archetype
 * (never silently falling back to OCEAN AVE for unrelated bands).
 */
export function classifyToneArchetype(prompt: string): {
  archetype: OfflineToneArchetype
  patchName: string
} {
  const lower = prompt.toLowerCase()

  if (
    /foo\s*fighters|monkey\s*wrench|colour\s+and\s+the\s+shape|everlong|dave\s+grohl/.test(
      lower,
    )
  ) {
    return {
      archetype: 'FOO_FIGHTERS',
      patchName: /monkey\s*wrench/.test(lower) ? 'MONKEY WRN' : 'FOO FIGHT ',
    }
  }

  if (/siamese|pumpkins|muff|fuzz|shoegaze/.test(lower)) {
    return {
      archetype: 'SIAMESE_FUZZ',
      patchName: /siamese|pumpkins/.test(lower)
        ? 'SIAMESE DR'
        : derivePatchNameFromPrompt(prompt, 'FUZZ 90S  '),
    }
  }

  if (/\b(clean|limpo|dedilhado|arpejo|indie)\b/.test(lower)) {
    return {
      archetype: 'CLEAN_INDIE',
      patchName: derivePatchNameFromPrompt(prompt, 'CLEAN 90S '),
    }
  }

  if (/\b(metal|hardcore|heavy|pesado|deftones|linkin|drop\s*c)\b/.test(lower)) {
    return {
      archetype: 'HIGH_GAIN_METAL',
      patchName: derivePatchNameFromPrompt(prompt, 'HI GAIN   '),
    }
  }

  if (/\b(punk|yellowcard|ocean\s*ave|blink|paramore)\b/.test(lower)) {
    return {
      archetype: 'PUNK_RECTI',
      patchName: /yellowcard|ocean\s*ave/.test(lower)
        ? 'OCEAN AVE '
        : derivePatchNameFromPrompt(prompt, 'PUNK DRV  '),
    }
  }

  return {
    archetype: 'ALT_ROCK_MS800',
    patchName: derivePatchNameFromPrompt(prompt, 'ALT ROCK  '),
  }
}
