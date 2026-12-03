import type { EffectParameter } from '../entities/patch'

/**
 * Retorna true para parâmetros binários (0/1), como BOOST, MODE, INPUT, MIC, DETCT ou TAIL,
 * que devem ser renderizados como chave seletora (ToggleSwitch) em vez de knob contínuo.
 */
export function isBinaryParameter(param: EffectParameter): boolean {
  return param.max - param.min === 1
}
