import {
  anioDe,
  diasLaborados360,
  diffDiasInclusivo,
  fechaValida,
  inicioAnio,
  inicioSemestre,
  sumarDias,
} from './fechas'
import { formatNumero } from './formato'
import {
  diasSemanaEfectivos,
  esPagoPorTarifa,
  factorAuxilioJornada,
  factorJornada,
  minimoProporcional,
  modalidadDe,
  salarioMensualEquivalente,
} from './jornada'
import { ANIOS_DISPONIBLES, getParametros } from './parametros'
import type {
  Concepto,
  Deduccion,
  EntradaLiquidacion,
  ModoPrima,
  ResultadoLiquidacion,
} from './types'

const r0 = (valor: number) => Math.round(valor + 1e-9)

// Factor prestacional mínimo del salario integral (Art. 132 CST): 30 %.
const FACTOR_PRESTACIONAL_INTEGRAL = 0.3

interface Segmento {
  anio: number
  dias: number
}

/** Divide un periodo [desde, hasta] en segmentos por año calendario. */
function diasPorAnio(desde: string, hasta: string): Segmento[] {
  const resultado: Segmento[] = []
  let cursor = desde
  while (cursor <= hasta) {
    const anio = anioDe(cursor)
    const finAnio = `${anio}-12-31`
    const hastaSegmento = finAnio < hasta ? finAnio : hasta
    resultado.push({ anio, dias: diasLaborados360(cursor, hastaSegmento) })
    cursor = sumarDias(hastaSegmento, 1)
  }
  return resultado
}

/**
 * Calcula una liquidación laboral definitiva según el CST colombiano.
 *
 * Supuestos de la versión 1:
 * - Los días se cuentan con convención 30/360: mes completo = 30 días,
 *   año = 360. Los meses parciales se cuentan por diferencia de días dentro
 *   del mes (p. ej. del 15 al 30 = 15 días).
 * - Cesantías, prima y vacaciones se calculan sobre el salario reportado
 *   (último salario o promedio variable). Si hubo cambios salariales, el
 *   usuario debe reportar el promedio del último año.
 * - Las cesantías ya consignadas y la prima ya pagada se excluyen con las
 *   fechas opcionales.
 * - La retención en la fuente se ingresa manualmente; no se calcula sola.
 */
export function calcularLiquidacion(entrada: EntradaLiquidacion): ResultadoLiquidacion {
  const { contrato, terminacion } = entrada
  const parametros = getParametros(entrada.anioParametros)
  const advertencias: string[] = []

  if (!fechaValida(contrato.fechaIngreso) || !fechaValida(contrato.fechaRetiro)) {
    throw new Error('Las fechas de ingreso y retiro deben ser válidas (YYYY-MM-DD).')
  }

  const diasTotales = diasLaborados360(contrato.fechaIngreso, contrato.fechaRetiro)
  if (diasTotales <= 0) {
    throw new Error('La fecha de retiro debe ser posterior o igual a la fecha de ingreso.')
  }

  if (parametros.anio !== entrada.anioParametros) {
    advertencias.push(
      `No hay parámetros cargados para ${entrada.anioParametros}. Se usaron los de ${parametros.anio}.`,
    )
  }

  const aniosEquivalentes = diasTotales / 360
  const salarioEsMinimo = contrato.salarioEsMinimo
  const modalidad = modalidadDe(contrato)
  const esPorTarifa = esPagoPorTarifa(modalidad)
  const factorAuxilio = factorAuxilioJornada(contrato)
  const esIntegral =
    contrato.tipoSalario === 'integral' && !salarioEsMinimo && modalidad === 'completa'

  const anioRetiro = anioDe(contrato.fechaRetiro)
  const parametrosRetiro = getParametros(anioRetiro)

  // Salario ordinario "final": el vigente al momento del retiro, expresado como
  // salario mensual equivalente. Es la base de vacaciones, indemnización y
  // salarios pendientes. En salario mínimo se usa el SMMLV del año de retiro
  // (proporcional a la jornada si es parcial o por tarifa); las prestaciones se
  // segmentan por año/semestre.
  const salarioOrdinario = salarioMensualEquivalente(contrato, parametrosRetiro)

  if (salarioEsMinimo && contrato.tipoSalario === 'integral') {
    advertencias.push(
      'No puedes combinar salario mínimo con salario integral. Se liquidó como salario mínimo.',
    )
  }

  if (contrato.tipoSalario === 'integral' && !salarioEsMinimo && modalidad !== 'completa') {
    advertencias.push(
      'El salario integral solo aplica a tiempo completo. Se liquidó como salario ordinario según la jornada.',
    )
  }

  if (!salarioEsMinimo && salarioOrdinario <= 0) {
    throw new Error('El salario o la tarifa debe ser mayor que cero.')
  }

  if (!salarioEsMinimo) {
    if (modalidad === 'completa' && salarioOrdinario < parametros.smmlv) {
      advertencias.push(
        `El salario ingresado (${formatNumero(salarioOrdinario)}) está por debajo del SMMLV ${parametros.anio}. Verifica el dato.`,
      )
    } else if (modalidad === 'parcial') {
      const minimo = parametros.smmlv * factorJornada(contrato, parametros.anio)
      if (salarioOrdinario < minimo) {
        advertencias.push(
          `El salario mensual (${formatNumero(salarioOrdinario)}) está por debajo del mínimo proporcional de la jornada (${formatNumero(minimo)}). Verifica el dato.`,
        )
      }
    } else if (modalidad === 'por_dias') {
      const minimo = minimoProporcional(contrato, parametros).dia
      if ((contrato.valorDia ?? 0) < minimo) {
        advertencias.push(
          `El valor del día (${formatNumero(contrato.valorDia ?? 0)}) está por debajo del mínimo proporcional (${formatNumero(minimo)} por día). Verifica el dato.`,
        )
      }
    } else if (modalidad === 'por_horas') {
      const minimo = minimoProporcional(contrato, parametros).hora
      if ((contrato.valorHora ?? 0) < minimo) {
        advertencias.push(
          `El valor de la hora (${formatNumero(contrato.valorHora ?? 0)}) está por debajo del mínimo proporcional (${formatNumero(minimo)} por hora). Verifica el dato.`,
        )
      }
    }
  }

  if (esPorTarifa && contrato.tipoSalario === 'variable' && contrato.promedioVariable > 0) {
    advertencias.push(
      'En pago por días u horas el salario se calcula con la tarifa; se ignoró el promedio variable.',
    )
  }

  if (modalidad !== 'completa') {
    advertencias.push(
      'Jornada parcial o pago por días/horas: los aportes a seguridad social tienen reglas propias (base mínima de un SMMLV si trabaja todo el mes; cotización por semanas si labora días sueltos) y no se calculan en esta herramienta.',
    )
  }

  if (
    esIntegral &&
    salarioOrdinario < parametros.smmlv * parametros.salarioIntegralSmmlv
  ) {
    advertencias.push(
      `El salario integral debe ser al menos ${parametros.salarioIntegralSmmlv} SMMLV (${formatNumero(
        parametros.smmlv * parametros.salarioIntegralSmmlv,
      )}). El valor ingresado no cumple ese mínimo; revisa el contrato.`,
    )
  }

  if (
    contrato.tipoSalario === 'variable' &&
    !salarioEsMinimo &&
    contrato.promedioVariable <= 0
  ) {
    advertencias.push(
      'Marcaste salario variable pero no ingresaste el promedio mensual de variables. Se usará solo el salario básico.',
    )
  }

  // Auxilio de transporte: lo controla el usuario. Por defecto aplica en
  // salario mínimo (SMMLV <= 2 SMMLV); puede desactivarse por acuerdo entre
  // las partes, en cuyo caso no entra en cesantías, prima ni salario pendiente.
  const auxilioAplica =
    contrato.recibeAuxilioTransporte &&
    (salarioEsMinimo ||
      salarioOrdinario <= parametros.smmlv * parametros.topeAuxilioSmmlv)
  const auxilioCompleto = salarioEsMinimo
    ? parametrosRetiro.auxilioTransporte
    : parametros.auxilioTransporte
  const auxilio = auxilioAplica ? r0(auxilioCompleto * factorAuxilio) : 0

  if (!contrato.recibeAuxilioTransporte) {
    advertencias.push(
      'Auxilio de transporte desactivado: cesantías y prima se liquidan sin auxilio (acuerdo entre las partes).',
    )
  } else if (!auxilioAplica) {
    advertencias.push(
      `El auxilio de transporte solo aplica hasta ${parametros.topeAuxilioSmmlv} SMMLV (${formatNumero(
        parametros.smmlv * parametros.topeAuxilioSmmlv,
      )}). No se incluyó en la base.`,
    )
  }

  if (esIntegral) {
    advertencias.push(
      'Salario integral: las cesantías, intereses y prima están incluidos en el factor prestacional. Solo se liquidan vacaciones, salario pendiente e indemnización.',
    )
  }

  if (salarioEsMinimo) {
    advertencias.push(
      contrato.recibeAuxilioTransporte
        ? 'Salario mínimo: las prestaciones se liquidan por año y semestre con el SMMLV y el auxilio vigentes en cada periodo.'
        : 'Salario mínimo: las prestaciones se liquidan por año y semestre con el SMMLV vigente en cada periodo, sin auxilio de transporte.',
    )

    const anioMinimo = Math.min(...ANIOS_DISPONIBLES)
    const anioIngreso = anioDe(contrato.fechaIngreso)
    if (anioIngreso < anioMinimo) {
      advertencias.push(
        `Solo hay parámetros desde ${anioMinimo}. Los periodos anteriores a ${anioMinimo} se liquidan con el SMMLV de ${anioMinimo}.`,
      )
    }
  }

  const basePrestaciones = esIntegral ? 0 : salarioOrdinario + auxilio
  // En salario integral las vacaciones se liquidan sobre el salario base:
  // integral ÷ (1 + factor prestacional del 30 %), no sobre el integral completo.
  const baseVacaciones = esIntegral
    ? salarioOrdinario / (1 + FACTOR_PRESTACIONAL_INTEGRAL)
    : salarioOrdinario

  const conceptos: Concepto[] = []
  const deducciones: Deduccion[] = []

  // ---------------------------------------------------------------------------
  // Cesantías e intereses
  // ---------------------------------------------------------------------------
  let desdeCesantias = contrato.fechaIngreso
  let diasCesantias = diasTotales

  if (terminacion.cesantiasConsignadasHasta) {
    if (!fechaValida(terminacion.cesantiasConsignadasHasta)) {
      advertencias.push('La fecha de cesantías consignadas no es válida; se liquidó todo el periodo.')
    } else if (terminacion.cesantiasConsignadasHasta >= contrato.fechaRetiro) {
      diasCesantias = 0
      advertencias.push(
        'Las cesantías ya estaban consignadas hasta la fecha de retiro; no hay cesantías pendientes.',
      )
    } else {
      desdeCesantias = sumarDias(terminacion.cesantiasConsignadasHasta, 1)
      diasCesantias = diasLaborados360(desdeCesantias, contrato.fechaRetiro)
    }
  }

  // Auxilio de transporte de un año concreto: lo controla el usuario; en
  // salario mínimo aplica el del año, y en los demás casos solo si el salario
  // no supera el tope de ese año.
  const auxilioPorAnio = (anio: number): number => {
    if (!contrato.recibeAuxilioTransporte) return 0
    const p = getParametros(anio)
    if (!salarioEsMinimo && salarioOrdinario > p.smmlv * p.topeAuxilioSmmlv) return 0
    return r0(p.auxilioTransporte * factorAuxilio)
  }

  // Salario mensual de referencia para un año: en salario mínimo es el SMMLV
  // de ese año (proporcional a la jornada si no es tiempo completo).
  const salarioAnio = (anio: number): number => {
    const p = getParametros(anio)
    return salarioEsMinimo
      ? Math.round(p.smmlv * factorJornada(contrato, anio))
      : salarioOrdinario
  }

  let cesantias = 0
  let intereses = 0
  const detalleCesantias: string[] = []
  const segmentosCesantias = diasPorAnio(desdeCesantias, contrato.fechaRetiro)

  if (!esIntegral && diasCesantias > 0) {
    for (const segmento of segmentosCesantias) {
      const p = getParametros(segmento.anio)
      const aux = auxilioPorAnio(segmento.anio)
      const salarioSegmento = salarioAnio(segmento.anio)
      const base = salarioSegmento + aux
      const ces = r0((base * segmento.dias) / 360)
      const int = r0((ces * segmento.dias * p.tasaInteresCesantias) / 360)
      cesantias += ces
      intereses += int
      detalleCesantias.push(
        `${segmento.anio}: (${formatNumero(salarioSegmento)} + ${formatNumero(aux)}) × ${segmento.dias} días = ${formatNumero(ces)}`,
      )
    }
  }

  const segmentado = segmentosCesantias.length > 1

  if (!esIntegral) {
    conceptos.push({
      id: 'cesantias',
      nombre: 'Cesantías',
      categoria: 'prestacion',
      base: basePrestaciones,
      dias: diasCesantias,
      formula: salarioEsMinimo || segmentado
        ? 'Σ por año (salario + auxilio vigentes) × días / 360'
        : `(${formatNumero(basePrestaciones)} × ${diasCesantias}) / 360`,
      valor: cesantias,
      norma: 'Art. 249 CST; Ley 50 de 1990',
      nota: auxilioAplica
        ? 'Incluye el auxilio de transporte en la base, conforme a la práctica laboral.'
        : undefined,
      detalle: salarioEsMinimo || segmentado ? detalleCesantias : undefined,
    })

    conceptos.push({
      id: 'intereses_cesantias',
      nombre: 'Intereses sobre cesantías',
      categoria: 'prestacion',
      base: cesantias,
      dias: diasCesantias,
      formula: salarioEsMinimo || segmentado
        ? 'Σ por año (cesantías × días × 12%) / 360'
        : `(${formatNumero(cesantias)} × ${diasCesantias} × 12%) / 360`,
      valor: intereses,
      norma: 'Ley 52 de 1975; Art. 99 Ley 50 de 1990',
    })
  }

  // ---------------------------------------------------------------------------
  // Prima de servicios
  // ---------------------------------------------------------------------------
  const maxFecha = (a: string, b: string) => (a > b ? a : b)
  // Compatibilidad: un caso guardado o una fila de lote sin `modoPrima` conserva
  // el comportamiento anterior (fecha de último pago si existe; si no, semestral).
  const modoPrima: ModoPrima =
    terminacion.modoPrima ??
    (terminacion.ultimoPagoPrima ? 'ultimo_pago' : 'semestral')

  let desdePrima = contrato.fechaIngreso
  let notaModoPrima = ''

  if (modoPrima === 'semestral') {
    desdePrima = maxFecha(inicioSemestre(contrato.fechaRetiro), contrato.fechaIngreso)
    if (terminacion.primaJunioPagada) {
      // La prima del primer semestre ya se pagó: el periodo causado arranca el 1 de julio.
      desdePrima = maxFecha(
        sumarDias(`${anioDe(contrato.fechaRetiro)}-06-30`, 1),
        contrato.fechaIngreso,
      )
      notaModoPrima =
        'Prima del primer semestre (junio) ya pagada; se liquida desde el 1 de julio.'
    } else {
      notaModoPrima = 'Periodo causado desde el inicio del semestre actual.'
    }
  } else if (modoPrima === 'anual') {
    desdePrima = maxFecha(inicioAnio(contrato.fechaRetiro), contrato.fechaIngreso)
    notaModoPrima =
      'Periodo anual por acuerdo entre las partes: causado desde el 1 de enero del año de retiro, o desde el ingreso si fue posterior.'
  } else if (modoPrima === 'todo') {
    desdePrima = contrato.fechaIngreso
    notaModoPrima =
      'Todo el vínculo laboral: causado desde la fecha de ingreso hasta el retiro.'
  } else {
    // ultimo_pago
    if (fechaValida(terminacion.ultimoPagoPrima)) {
      desdePrima = maxFecha(
        sumarDias(terminacion.ultimoPagoPrima, 1),
        contrato.fechaIngreso,
      )
      notaModoPrima = `Periodo causado desde el día siguiente al último pago de prima (${terminacion.ultimoPagoPrima}).`
    } else {
      desdePrima = maxFecha(inicioSemestre(contrato.fechaRetiro), contrato.fechaIngreso)
      notaModoPrima = 'Periodo causado desde el inicio del semestre actual.'
      advertencias.push(
        'No se indicó una fecha válida de último pago de prima; se liquidó desde el inicio del semestre actual.',
      )
    }
  }

  if (modoPrima !== 'semestral' && terminacion.primaJunioPagada) {
    advertencias.push(
      'La marca de prima de junio ya pagada solo aplica en modo semestral; se ignoró.',
    )
  }

  if (modoPrima !== 'ultimo_pago' && terminacion.ultimoPagoPrima) {
    advertencias.push(
      'La fecha de último pago de prima no aplica en el periodo elegido; se ignoró.',
    )
  }

  if (
    modoPrima === 'semestral' &&
    !terminacion.primaJunioPagada &&
    desdePrima > contrato.fechaIngreso
  ) {
    advertencias.push(
      'Solo se liquida la prima del semestre actual. Si hay primas de periodos anteriores sin pagar, elige el periodo «Anual», «Todo el vínculo» o «Desde último pago».',
    )
  }

  const diasPrima = Math.max(0, diasLaborados360(desdePrima, contrato.fechaRetiro))

  let prima = 0
  const detallePrima: string[] = []
  const segmentosPrima = diasPorAnio(desdePrima, contrato.fechaRetiro)

  if (!esIntegral && diasPrima > 0) {
    for (const segmento of segmentosPrima) {
      const aux = auxilioPorAnio(segmento.anio)
      const salarioSegmento = salarioAnio(segmento.anio)
      const base = salarioSegmento + aux
      const valor = r0((base * segmento.dias) / 360)
      prima += valor
      detallePrima.push(
        `${segmento.anio}: (${formatNumero(salarioSegmento)} + ${formatNumero(aux)}) × ${segmento.dias} días = ${formatNumero(valor)}`,
      )
    }
  }

  if (modoPrima === 'semestral' && terminacion.primaJunioPagada && diasPrima <= 0) {
    advertencias.push(
      'Marcaste la prima de junio como ya pagada; no queda prima pendiente en este periodo.',
    )
  }

  if (
    modoPrima === 'ultimo_pago' &&
    fechaValida(terminacion.ultimoPagoPrima) &&
    terminacion.ultimoPagoPrima >= contrato.fechaRetiro
  ) {
    advertencias.push(
      'La prima ya estaba pagada hasta la fecha de retiro; no hay prima pendiente.',
    )
  }

  if (!esIntegral) {
    const segmentadoPrima = segmentosPrima.length > 1
    conceptos.push({
      id: 'prima',
      nombre: 'Prima de servicios',
      categoria: 'prestacion',
      base: basePrestaciones,
      dias: diasPrima,
      formula:
        salarioEsMinimo || segmentadoPrima
          ? 'Σ por año (salario + auxilio vigentes) × días / 360'
          : `(${formatNumero(basePrestaciones)} × ${diasPrima}) / 360`,
      valor: prima,
      norma: 'Arts. 306 a 308 CST',
      nota: notaModoPrima,
      detalle: salarioEsMinimo || segmentadoPrima ? detallePrima : undefined,
    })
  }

  // ---------------------------------------------------------------------------
  // Vacaciones
  // ---------------------------------------------------------------------------
  const diasVacacionesCausados =
    (parametros.diasVacacionesPorAnio * diasTotales) / 360
  const diasVacacionesDisfrutados = Math.max(0, terminacion.diasVacacionesDisfrutados)
  const diasVacacionesPendientes = Math.max(
    0,
    diasVacacionesCausados - diasVacacionesDisfrutados,
  )

  if (diasVacacionesDisfrutados > diasVacacionesCausados) {
    advertencias.push(
      'Los días de vacaciones disfrutados superan los causados. Se liquidaron cero días pendientes.',
    )
  }

  const vacaciones = r0((baseVacaciones / 30) * diasVacacionesPendientes)
  conceptos.push({
    id: 'vacaciones',
    nombre: 'Vacaciones causadas y no disfrutadas',
    categoria: 'prestacion',
    base: baseVacaciones,
    dias: Number(diasVacacionesPendientes.toFixed(2)),
    formula: `(${formatNumero(baseVacaciones)} / 30) × ${Number(
      diasVacacionesPendientes.toFixed(2),
    )}`,
    valor: vacaciones,
    norma: 'Arts. 186 a 192 CST',
    nota: esIntegral
      ? 'Salario integral: la base de vacaciones es el integral dividido por 1.3 (factor prestacional).'
      : 'La base de vacaciones no incluye el auxilio de transporte.',
  })

  // ---------------------------------------------------------------------------
  // Indemnización por despido sin justa causa
  // ---------------------------------------------------------------------------
  const esDespidoSinJusta = terminacion.motivo === 'despido_sin_justa'
  let diasIndemnizacion = 0
  let notaIndemnizacion: string | undefined

  if (esDespidoSinJusta) {
    if (contrato.tipo === 'indefinido') {
      const limite10 = parametrosRetiro.smmlv * 10
      const baseDias = salarioOrdinario < limite10 ? 30 : 20
      const incremento = salarioOrdinario < limite10 ? 20 : 15

      diasIndemnizacion =
        aniosEquivalentes >= 1
          ? baseDias + incremento * (aniosEquivalentes - 1)
          : baseDias * aniosEquivalentes

      notaIndemnizacion =
        salarioOrdinario < limite10
          ? 'Salario inferior a 10 SMMLV: 30 días por el primer año y 20 por cada año adicional, proporcional por fracción.'
          : 'Salario igual o superior a 10 SMMLV: 20 días por el primer año y 15 por cada año adicional, proporcional por fracción.'
    } else if (contrato.tipo === 'fijo') {
      let diasRestantes = 0
      if (contrato.fechaFinContrato && fechaValida(contrato.fechaFinContrato)) {
        diasRestantes = Math.max(
          0,
          diffDiasInclusivo(contrato.fechaRetiro, contrato.fechaFinContrato) - 1,
        )
      } else {
        advertencias.push(
          'No ingresaste la fecha de fin del contrato a término fijo. Se usó el mínimo legal de 15 días.',
        )
      }
      diasIndemnizacion = Math.max(15, diasRestantes)
      notaIndemnizacion =
        'Contrato a término fijo: salarios del tiempo que faltaba para el vencimiento, con mínimo de 15 días.'
    } else {
      diasIndemnizacion = 15
      notaIndemnizacion =
        'Contrato por obra o labor: se usa el mínimo legal de 15 días. Si conoces el tiempo restante de la obra, el valor puede ser mayor.'
      advertencias.push(
        'Para contrato por obra o labor se liquidó el mínimo legal de 15 días. Verifica el tiempo restante de la obra.',
      )
    }

    const valorIndemnizacion = r0((salarioOrdinario / 30) * diasIndemnizacion)
    conceptos.push({
      id: 'indemnizacion',
      nombre: 'Indemnización por despido sin justa causa',
      categoria: 'indemnizacion',
      base: salarioOrdinario,
      dias: Number(diasIndemnizacion.toFixed(2)),
      formula: `(${formatNumero(salarioOrdinario)} / 30) × ${Number(
        diasIndemnizacion.toFixed(2),
      )}`,
      valor: valorIndemnizacion,
      norma: 'Art. 64 CST; Ley 789 de 2002',
      nota: notaIndemnizacion,
    })
  } else if (terminacion.motivo === 'despido_con_justa') {
    advertencias.push('No hay indemnización por despido con justa causa.')
  } else if (terminacion.motivo === 'fin_plazo' && contrato.tipo !== 'fijo') {
    advertencias.push('El motivo "fin de plazo" no corresponde a un contrato a término fijo.')
  } else if (terminacion.motivo === 'fin_obra' && contrato.tipo !== 'obra') {
    advertencias.push('El motivo "fin de obra" no corresponde a un contrato por obra o labor.')
  }

  // ---------------------------------------------------------------------------
  // Salario y auxilio pendientes
  // ---------------------------------------------------------------------------
  const diasSalarioPendiente = Math.max(0, terminacion.diasSalarioPendiente)
  const horasPendientes = Math.max(0, terminacion.horasPendientes ?? 0)
  const minimosRetiro = minimoProporcional(contrato, parametrosRetiro)
  let salarioPendiente = 0
  // Días equivalentes del pendiente para prorratear el auxilio de transporte.
  let diasAuxilioPendiente = diasSalarioPendiente

  if (modalidad === 'por_horas') {
    if (diasSalarioPendiente > 0) {
      advertencias.push(
        'En pago por horas el salario pendiente se liquida con las horas pendientes; se ignoraron los días de salario pendiente ingresados.',
      )
    }
    if (horasPendientes > 0) {
      const tarifaHora = salarioEsMinimo
        ? minimosRetiro.hora
        : Math.max(0, contrato.valorHora ?? 0)
      salarioPendiente = r0(tarifaHora * horasPendientes)
      conceptos.push({
        id: 'salario_pendiente',
        nombre: 'Salario pendiente por horas',
        categoria: 'salario',
        base: tarifaHora,
        dias: horasPendientes,
        unidad: 'horas',
        formula: `${formatNumero(tarifaHora)} × ${horasPendientes} horas`,
        valor: salarioPendiente,
        norma: 'Art. 127 CST',
      })
      const horasDia =
        Math.max(0, contrato.horasSemanales ?? 0) / Math.max(1, diasSemanaEfectivos(contrato))
      diasAuxilioPendiente = horasDia > 0 ? Number((horasPendientes / horasDia).toFixed(2)) : 0
    }
  } else if (diasSalarioPendiente > 0) {
    if (modalidad === 'por_dias') {
      const tarifaDia = salarioEsMinimo
        ? minimosRetiro.dia
        : Math.max(0, contrato.valorDia ?? 0)
      salarioPendiente = r0(tarifaDia * diasSalarioPendiente)
      conceptos.push({
        id: 'salario_pendiente',
        nombre: 'Salario pendiente',
        categoria: 'salario',
        base: tarifaDia,
        dias: diasSalarioPendiente,
        formula: `${formatNumero(tarifaDia)} × ${diasSalarioPendiente} días`,
        valor: salarioPendiente,
        norma: 'Art. 127 CST',
      })
    } else {
      salarioPendiente = r0((salarioOrdinario / 30) * diasSalarioPendiente)
      conceptos.push({
        id: 'salario_pendiente',
        nombre: 'Salario pendiente',
        categoria: 'salario',
        base: salarioOrdinario,
        dias: diasSalarioPendiente,
        formula: `(${formatNumero(salarioOrdinario)} / 30) × ${diasSalarioPendiente}`,
        valor: salarioPendiente,
        norma: 'Art. 127 CST',
      })
    }
  }

  if (salarioPendiente > 0 && auxilioAplica && diasAuxilioPendiente > 0) {
    conceptos.push({
      id: 'auxilio_pendiente',
      nombre: 'Auxilio de transporte pendiente',
      categoria: 'salario',
      base: auxilio,
      dias: diasAuxilioPendiente,
      formula: `(${formatNumero(auxilio)} / 30) × ${diasAuxilioPendiente}`,
      valor: r0((auxilio / 30) * diasAuxilioPendiente),
      norma: 'Ley 15 de 1959; Art. 128 CST',
      nota: 'No es salario y no tiene deducciones de seguridad social.',
    })
  }

  // ---------------------------------------------------------------------------
  // Sanción por mora (opcional)
  // ---------------------------------------------------------------------------
  if (
    terminacion.incluirSancionMora &&
    terminacion.fechaPagoLiquidacion &&
    fechaValida(terminacion.fechaPagoLiquidacion)
  ) {
    const diasMoraReal = Math.max(
      0,
      diffDiasInclusivo(contrato.fechaRetiro, terminacion.fechaPagoLiquidacion) - 1,
    )
    const diasMora = Math.min(720, diasMoraReal)

    if (diasMoraReal > 720) {
      advertencias.push(
        'La sanción por mora se limitó a 24 meses (720 días), conforme al Art. 65 CST.',
      )
    }

    if (diasMora > 0) {
      conceptos.push({
        id: 'sancion_mora',
        nombre: 'Sanción por mora en el pago de la liquidación',
        categoria: 'sancion',
        base: salarioOrdinario,
        dias: diasMora,
        formula: `(${formatNumero(salarioOrdinario)} / 30) × ${diasMora}`,
        valor: r0((salarioOrdinario / 30) * diasMora),
        norma: 'Art. 65 CST; Ley 789 de 2002',
        nota: 'Estimación. Procede si la liquidación no se pagó al terminar el contrato; puede incluir indexación.',
      })
    }
  }

  // ---------------------------------------------------------------------------
  // Deducciones
  // ---------------------------------------------------------------------------
  const baseAportes = salarioPendiente
  const salud = r0(baseAportes * 0.04)
  const pension = r0(baseAportes * 0.04)
  const fsp =
    salarioOrdinario >= parametros.smmlv * 4 ? r0(baseAportes * 0.01) : 0

  if (salud > 0) {
    deducciones.push({
      id: 'salud',
      nombre: 'Aporte a salud (empleado)',
      base: baseAportes,
      formula: `${formatNumero(baseAportes)} × 4%`,
      valor: salud,
      norma: 'Ley 100 de 1993',
    })
  }

  if (pension > 0) {
    deducciones.push({
      id: 'pension',
      nombre: 'Aporte a pensión (empleado)',
      base: baseAportes,
      formula: `${formatNumero(baseAportes)} × 4%`,
      valor: pension,
      norma: 'Ley 100 de 1993',
    })
  }

  if (fsp > 0) {
    deducciones.push({
      id: 'fsp',
      nombre: 'Fondo de Solidaridad Pensional',
      base: baseAportes,
      formula: `${formatNumero(baseAportes)} × 1%`,
      valor: fsp,
      norma: 'Art. 27 Ley 100 de 1993',
      nota: 'Aproximado. La tarifa exacta depende del rango salarial.',
    })
  }

  const retencion = Math.max(0, terminacion.retencionFuente)
  if (retencion > 0) {
    deducciones.push({
      id: 'retencion',
      nombre: 'Retención en la fuente',
      base: retencion,
      formula: 'Valor ingresado manualmente',
      valor: retencion,
      norma: 'Art. 383 ET',
      nota: 'No se calcula automáticamente. Verifica con tu contador.',
    })
  }

  const otras = Math.max(0, terminacion.otrasDeducciones)
  if (otras > 0) {
    deducciones.push({
      id: 'otras',
      nombre: 'Otras deducciones',
      base: otras,
      formula: 'Valor ingresado manualmente',
      valor: otras,
      norma: 'Autorización o título válido',
      nota: 'Préstamos, libranzas, embargos u otras deducciones autorizadas.',
    })
  }

  const totalDevengado = conceptos.reduce((total, concepto) => total + concepto.valor, 0)
  const totalDeducciones = deducciones.reduce((total, deduccion) => total + deduccion.valor, 0)
  const netoPagar = totalDevengado - totalDeducciones

  if (netoPagar < 0) {
    advertencias.push(
      'Las deducciones superan los devengos. Revisa los valores antes de pagar.',
    )
  }

  if (diasTotales < 30) {
    advertencias.push(
      'La relación laboral es menor a 30 días. Revisa la proporcionalidad de cada concepto.',
    )
  }

  return {
    entrada,
    parametros,
    diasTotales,
    aniosEquivalentes,
    salarioOrdinario,
    auxilio,
    auxilioAplica,
    esIntegral,
    basePrestaciones,
    baseVacaciones,
    elegibleIndemnizacion: esDespidoSinJusta,
    conceptos: conceptos,
    deducciones,
    totalDevengado,
    totalDeducciones,
    netoPagar,
    advertencias,
  }
}

export const ADVERTENCIA_GENERAL =
  'Herramienta de estimación. No cubre sector público, cesantías retroactivas anteriores a 1990, convenciones colectivas, salarios en especie ni casos con reglas especiales.'
