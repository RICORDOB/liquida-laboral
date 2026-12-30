import { hoyISO } from './fechas'
import { modalidadDe } from './jornada'
import { anioVigente } from './parametros'
import type { EntradaLiquidacion, FormularioLiquidacion, ModoPrima } from './types'

/**
 * Resuelve el periodo de prima que corresponde a un formulario o a una entrada.
 * Sin `modoPrima` (borradores o casos anteriores) se conserva el comportamiento
 * previo: `ultimo_pago` si hay fecha de último pago; si no, `semestral`.
 */
export function modoPrimaEfectivo(
  modo: ModoPrima | undefined,
  ultimoPagoPrima: string,
): ModoPrima {
  return modo ?? (ultimoPagoPrima ? 'ultimo_pago' : 'semestral')
}

export const FORMULARIO_INICIAL: FormularioLiquidacion = {
  nombre: '',
  documento: '',
  anioParametros: String(anioVigente()),
  tipoContrato: 'indefinido',
  fechaIngreso: '',
  fechaRetiro: hoyISO(),
  fechaFinContrato: '',
  tipoSalario: 'fijo',
  modalidadJornada: 'completa',
  horasSemanales: '20',
  diasSemana: '5',
  horasPorDia: '8',
  valorDia: '',
  valorHora: '',
  salarioBasico: '',
  promedioVariable: '',
  recibeAuxilioTransporte: true,
  salarioEsMinimo: false,
  motivo: 'renuncia',
  diasVacacionesDisfrutados: '0',
  diasSalarioPendiente: '0',
  horasPendientes: '0',
  cesantiasConsignadasHasta: '',
  ultimoPagoPrima: '',
  modoPrima: 'semestral',
  primaJunioPagada: false,
  incluirSancionMora: false,
  fechaPagoLiquidacion: '',
  otrasDeducciones: '0',
  retencionFuente: '0',
}

function aNumeroMoneda(valor: string | undefined): number {
  const limpio = (valor ?? '').replace(/[^\d-]/g, '')
  const numero = Number(limpio)
  return Number.isFinite(numero) ? numero : 0
}

function aNumeroDecimal(valor: string | undefined): number {
  const numero = Number((valor ?? '').replace(',', '.'))
  return Number.isFinite(numero) ? numero : 0
}

/**
 * Completa un borrador o caso antiguo con los valores por defecto de los campos
 * nuevos (jornada). Sin modalidad guardada se asume tiempo completo.
 */
export function normalizarFormulario(
  parcial: Partial<FormularioLiquidacion> | null | undefined,
): FormularioLiquidacion {
  return { ...FORMULARIO_INICIAL, ...(parcial ?? {}) }
}

export function aEntrada(
  formulario: FormularioLiquidacion,
  anioParametros: number = anioVigente(),
): EntradaLiquidacion {
  const anio = Number(formulario.anioParametros) || anioParametros
  const modalidad = formulario.modalidadJornada ?? 'completa'
  // En pago por días u horas el salario se define por tarifa, no por tipo de salario.
  const tipoSalario =
    modalidad === 'por_dias' || modalidad === 'por_horas' ? 'fijo' : formulario.tipoSalario

  return {
    empleado: {
      nombre: formulario.nombre.trim(),
      documento: formulario.documento.trim(),
    },
    contrato: {
      tipo: formulario.tipoContrato,
      fechaIngreso: formulario.fechaIngreso,
      fechaRetiro: formulario.fechaRetiro,
      fechaFinContrato: formulario.fechaFinContrato,
      tipoSalario,
      salarioBasico: aNumeroMoneda(formulario.salarioBasico),
      promedioVariable: aNumeroMoneda(formulario.promedioVariable),
      recibeAuxilioTransporte: formulario.recibeAuxilioTransporte,
      salarioEsMinimo: formulario.salarioEsMinimo,
      modalidadJornada: modalidad,
      horasSemanales: aNumeroDecimal(formulario.horasSemanales),
      diasSemana: aNumeroDecimal(formulario.diasSemana),
      horasPorDia: aNumeroDecimal(formulario.horasPorDia),
      valorDia: aNumeroMoneda(formulario.valorDia),
      valorHora: aNumeroMoneda(formulario.valorHora),
    },
    terminacion: {
      motivo: formulario.motivo,
      diasVacacionesDisfrutados: aNumeroDecimal(formulario.diasVacacionesDisfrutados),
      diasSalarioPendiente: aNumeroDecimal(formulario.diasSalarioPendiente),
      horasPendientes: aNumeroDecimal(formulario.horasPendientes),
      cesantiasConsignadasHasta: formulario.cesantiasConsignadasHasta,
      ultimoPagoPrima: formulario.ultimoPagoPrima,
      modoPrima: modoPrimaEfectivo(formulario.modoPrima, formulario.ultimoPagoPrima),
      primaJunioPagada: formulario.primaJunioPagada ?? false,
      incluirSancionMora: formulario.incluirSancionMora,
      fechaPagoLiquidacion: formulario.fechaPagoLiquidacion,
      otrasDeducciones: aNumeroMoneda(formulario.otrasDeducciones),
      retencionFuente: aNumeroMoneda(formulario.retencionFuente),
    },
    anioParametros: anio,
  }
}

export function formularioDesdeEntrada(entrada: EntradaLiquidacion): FormularioLiquidacion {
  return {
    nombre: entrada.empleado.nombre,
    documento: entrada.empleado.documento,
    anioParametros: String(entrada.anioParametros),
    tipoContrato: entrada.contrato.tipo,
    fechaIngreso: entrada.contrato.fechaIngreso,
    fechaRetiro: entrada.contrato.fechaRetiro,
    fechaFinContrato: entrada.contrato.fechaFinContrato,
    tipoSalario: entrada.contrato.tipoSalario,
    modalidadJornada: modalidadDe(entrada.contrato),
    horasSemanales: String(entrada.contrato.horasSemanales ?? 20),
    diasSemana: String(entrada.contrato.diasSemana ?? 5),
    horasPorDia: String(entrada.contrato.horasPorDia ?? 8),
    valorDia: entrada.contrato.valorDia ? String(entrada.contrato.valorDia) : '',
    valorHora: entrada.contrato.valorHora ? String(entrada.contrato.valorHora) : '',
    salarioBasico: String(entrada.contrato.salarioBasico),
    promedioVariable: String(entrada.contrato.promedioVariable),
    recibeAuxilioTransporte: entrada.contrato.recibeAuxilioTransporte,
    salarioEsMinimo: entrada.contrato.salarioEsMinimo,
    motivo: entrada.terminacion.motivo,
    diasVacacionesDisfrutados: String(entrada.terminacion.diasVacacionesDisfrutados),
    diasSalarioPendiente: String(entrada.terminacion.diasSalarioPendiente),
    horasPendientes: String(entrada.terminacion.horasPendientes ?? 0),
    cesantiasConsignadasHasta: entrada.terminacion.cesantiasConsignadasHasta,
    ultimoPagoPrima: entrada.terminacion.ultimoPagoPrima,
    modoPrima: modoPrimaEfectivo(
      entrada.terminacion.modoPrima,
      entrada.terminacion.ultimoPagoPrima,
    ),
    primaJunioPagada: entrada.terminacion.primaJunioPagada ?? false,
    incluirSancionMora: entrada.terminacion.incluirSancionMora,
    fechaPagoLiquidacion: entrada.terminacion.fechaPagoLiquidacion,
    otrasDeducciones: String(entrada.terminacion.otrasDeducciones),
    retencionFuente: String(entrada.terminacion.retencionFuente),
  }
}
