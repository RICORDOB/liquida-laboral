import { formatCOP, formatNumero } from './formato'
import type { EntradaLiquidacion, ModalidadJornada, Parametros } from './types'

export type Contrato = EntradaLiquidacion['contrato']

/** Semanas promedio por mes calendario (52 / 12). */
export const SEMANAS_POR_MES = 52 / 12

/** Días hábiles de referencia para el auxilio de transporte completo. */
const DIAS_SEMANA_AUXILIO_COMPLETO = 5

function noNegativo(valor: number | undefined): number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? valor : 0
}

/**
 * Jornada máxima semanal según la reducción gradual de la Ley 2101 de 2021
 * (y art. 11 de la Ley 2466 de 2025): 48 h hasta jul-2023, 47 desde jul-2023,
 * 46 desde jul-2024, 44 desde jul-2025 y 42 desde jul-2026.
 */
export function jornadaMaximaSemanal(fecha: string): number {
  if (fecha >= '2026-07-15') return 42
  if (fecha >= '2025-07-15') return 44
  if (fecha >= '2024-07-15') return 46
  if (fecha >= '2023-07-15') return 47
  return 48
}

/** Jornada máxima semanal vigente al cierre del año (para mínimos y etiquetas). */
export function jornadaMaximaAnio(anio: number): number {
  return jornadaMaximaSemanal(`${anio}-12-31`)
}

const MODALIDADES: readonly ModalidadJornada[] = [
  'completa',
  'parcial',
  'por_dias',
  'por_horas',
]

/** Modalidad efectiva: casos guardados o filas viejas sin el campo son `completa`. */
export function modalidadDe(contrato: Contrato): ModalidadJornada {
  const modalidad = contrato.modalidadJornada
  return modalidad && MODALIDADES.includes(modalidad) ? modalidad : 'completa'
}

export function esPagoPorTarifa(modalidad: ModalidadJornada): boolean {
  return modalidad === 'por_dias' || modalidad === 'por_horas'
}

export function diasSemanaEfectivos(contrato: Contrato): number {
  return noNegativo(contrato.diasSemana) || DIAS_SEMANA_AUXILIO_COMPLETO
}

export function horasPorDiaEfectivas(contrato: Contrato): number {
  return noNegativo(contrato.horasPorDia) || 8
}

/**
 * Proporción de la jornada máxima que trabaja el empleado en un año dado:
 * 1 = tiempo completo; 0.476 = 20 h de 42 h; etc.
 */
export function factorJornada(contrato: Contrato, anio: number): number {
  const maxima = jornadaMaximaAnio(anio)
  const modalidad = modalidadDe(contrato)

  if (modalidad === 'parcial' || modalidad === 'por_horas') {
    return Math.min(1, noNegativo(contrato.horasSemanales) / maxima)
  }

  if (modalidad === 'por_dias') {
    const horasSemana = diasSemanaEfectivos(contrato) * horasPorDiaEfectivas(contrato)
    return Math.min(1, horasSemana / maxima)
  }

  return 1
}

/**
 * Proporción del auxilio de transporte mensual. En pago por días u horas se
 * reconoce según los días de la semana trabajados, tomando 5 días como
 * referencia de auxilio completo (criterio del Mintrabajo para quien se
 * desplaza todos los días hábiles).
 */
export function factorAuxilioJornada(contrato: Contrato): number {
  const modalidad = modalidadDe(contrato)
  if (!esPagoPorTarifa(modalidad)) return 1
  return Math.min(1, diasSemanaEfectivos(contrato) / DIAS_SEMANA_AUXILIO_COMPLETO)
}

/**
 * Salario mensual equivalente con el que se liquidan las prestaciones:
 * - jornada completa / parcial: salario mensual reportado;
 * - por días: valor día × días/semana × 52/12;
 * - por horas: valor hora × horas/semana × 52/12;
 * - salario mínimo: SMMLV proporcional a la jornada (o completo).
 */
export function salarioMensualEquivalente(contrato: Contrato, parametros: Parametros): number {
  const modalidad = modalidadDe(contrato)

  if (contrato.salarioEsMinimo) {
    if (modalidad === 'completa') return parametros.smmlv
    return Math.round(parametros.smmlv * factorJornada(contrato, parametros.anio))
  }

  if (modalidad === 'por_dias') {
    return Math.round(
      noNegativo(contrato.valorDia) * diasSemanaEfectivos(contrato) * SEMANAS_POR_MES,
    )
  }

  if (modalidad === 'por_horas') {
    return Math.round(
      noNegativo(contrato.valorHora) * noNegativo(contrato.horasSemanales) * SEMANAS_POR_MES,
    )
  }

  const variable =
    contrato.tipoSalario === 'variable' ? noNegativo(contrato.promedioVariable) : 0
  return noNegativo(contrato.salarioBasico) + variable
}

export interface MinimosJornada {
  /** Valor mínimo de una hora ordinaria. */
  hora: number
  /** Valor mínimo de un día (según horas por día en pago por días; 8 h en el resto). */
  dia: number
  /** Salario mensual mínimo equivalente a la jornada. */
  mes: number
}

/** Mínimos legales proporcionales a la jornada para el año indicado. */
export function minimoProporcional(
  contrato: Contrato,
  parametros: Parametros,
  anio: number = parametros.anio,
): MinimosJornada {
  const maxima = jornadaMaximaAnio(anio)
  const hora = parametros.smmlv / (maxima * SEMANAS_POR_MES)
  const modalidad = modalidadDe(contrato)

  if (modalidad === 'por_dias') {
    return {
      hora,
      dia: hora * horasPorDiaEfectivas(contrato),
      mes: parametros.smmlv * factorJornada(contrato, anio),
    }
  }

  if (modalidad === 'parcial' || modalidad === 'por_horas') {
    return {
      hora,
      dia: hora * 8,
      mes: parametros.smmlv * factorJornada(contrato, anio),
    }
  }

  return { hora, dia: parametros.smmlv / 30, mes: parametros.smmlv }
}

export const ETIQUETAS_MODALIDAD: Record<ModalidadJornada, string> = {
  completa: 'Tiempo completo',
  parcial: 'Medio tiempo',
  por_dias: 'Por días',
  por_horas: 'Por horas',
}

/** Texto corto de la jornada para el resultado, el PDF y la vista previa. */
export function resumenJornada(contrato: Contrato, anio?: number): string | null {
  const modalidad = modalidadDe(contrato)
  if (modalidad === 'completa') return null

  const anioReferencia = anio ?? new Date().getFullYear()
  const maxima = jornadaMaximaAnio(anioReferencia)
  const horas = noNegativo(contrato.horasSemanales)
  const dias = diasSemanaEfectivos(contrato)

  if (modalidad === 'parcial') {
    const porcentaje = Math.round((horas / maxima) * 100)
    if (contrato.salarioEsMinimo) {
      return `Jornada parcial: ${formatNumero(horas)} h/semana (${porcentaje}% de la jornada máxima de ${maxima} h) · salario mínimo proporcional`
    }
    return `Jornada parcial: ${formatNumero(horas)} h/semana (${porcentaje}% de la jornada máxima de ${maxima} h)`
  }

  if (modalidad === 'por_dias') {
    const tarifa = contrato.salarioEsMinimo
      ? 'mínimo proporcional'
      : `${formatCOP(contrato.valorDia ?? 0)} por día`
    return `Pago por días: ${tarifa} · ${formatNumero(dias)} días/semana · ${formatNumero(horasPorDiaEfectivas(contrato))} h/día`
  }

  const tarifa = contrato.salarioEsMinimo
    ? 'mínimo proporcional'
    : `${formatCOP(contrato.valorHora ?? 0)} por hora`
  return `Pago por horas: ${tarifa} · ${formatNumero(horas)} h/semana · ${formatNumero(dias)} días/semana`
}
