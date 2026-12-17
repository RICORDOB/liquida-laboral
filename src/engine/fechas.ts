const MS_DIA = 86_400_000
const RE_ISO = /^\d{4}-\d{2}-\d{2}$/

/** Valida una fecha ISO (YYYY-MM-DD) incluyendo días reales del mes. */
export function fechaValida(fecha: string): boolean {
  if (!RE_ISO.test(fecha)) return false
  const [anio, mes, dia] = fecha.split('-').map(Number)
  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia))
  return (
    fechaUtc.getUTCFullYear() === anio &&
    fechaUtc.getUTCMonth() === mes - 1 &&
    fechaUtc.getUTCDate() === dia
  )
}

function aMs(fecha: string): number {
  const [anio, mes, dia] = fecha.split('-').map(Number)
  return Date.UTC(anio, mes - 1, dia)
}

/** Días calendario entre dos fechas, contando ambos extremos. */
export function diffDiasInclusivo(desde: string, hasta: string): number {
  return Math.round((aMs(hasta) - aMs(desde)) / MS_DIA) + 1
}

const diasDelMes = (anio: number, mes: number) =>
  new Date(Date.UTC(anio, mes, 0)).getUTCDate()

/**
 * Días laborados con la convención de nómina colombiana (30/360):
 * cada mes completo cuenta 30 días y los meses parciales se cuentan por
 * diferencia de días dentro del mes (p. ej. del 15 al 30 = 15 días).
 *
 * Invariantes: un año completo = 360, un semestre = 180, un mes = 30.
 * Ejemplo: 15/03 → 30/06 = 15 + 30 + 30 + 30 = 105 días.
 */
export function diasLaborados360(desde: string, hasta: string): number {
  if (hasta < desde) return 0

  const [anioInicio, mesInicio, diaInicio] = desde.split('-').map(Number)
  const [anioFin, mesFin, diaFin] = hasta.split('-').map(Number)

  let total = 0
  let anio = anioInicio
  let mes = mesInicio

  while (anio < anioFin || (anio === anioFin && mes <= mesFin)) {
    const ultimoDia = diasDelMes(anio, mes)
    const esPrimerMes = anio === anioInicio && mes === mesInicio
    const esUltimoMes = anio === anioFin && mes === mesFin
    const inicio = esPrimerMes ? Math.min(diaInicio, 30) : 1
    const fin = esUltimoMes ? diaFin : ultimoDia
    const finNominal = Math.min(fin, 30)

    if (inicio === 1 && fin === ultimoDia) {
      // Mes completo: 30 días nominales.
      total += 30
    } else if (esPrimerMes && esUltimoMes) {
      // Mismo mes parcial: diferencia de días (mínimo 1 si es un solo día).
      total += inicio === 1 ? finNominal : Math.max(1, finNominal - inicio)
    } else if (esPrimerMes) {
      // Cola del mes de ingreso: del día de ingreso al día 30 nominal.
      total += 30 - inicio
    } else {
      // Días del mes de retiro.
      total += finNominal
    }

    mes += 1
    if (mes > 12) {
      mes = 1
      anio += 1
    }
  }

  return total
}

export function sumarDias(fecha: string, dias: number): string {
  const resultado = new Date(aMs(fecha) + dias * MS_DIA)
  const anio = resultado.getUTCFullYear()
  const mes = String(resultado.getUTCMonth() + 1).padStart(2, '0')
  const dia = String(resultado.getUTCDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

/** Primer día del semestre al que pertenece la fecha (1-ene o 1-jul). */
export function inicioSemestre(fecha: string): string {
  const [anio, mes] = fecha.split('-').map(Number)
  return mes <= 6 ? `${anio}-01-01` : `${anio}-07-01`
}

/** Primer día del año al que pertenece la fecha (1-ene). */
export function inicioAnio(fecha: string): string {
  return `${fecha.slice(0, 4)}-01-01`
}

export function anioDe(fecha: string): number {
  return Number(fecha.slice(0, 4))
}

export function formatearFecha(fecha: string): string {
  if (!fechaValida(fecha)) return '—'
  const [anio, mes, dia] = fecha.split('-')
  return `${dia}/${mes}/${anio}`
}

export function hoyISO(): string {
  const hoy = new Date()
  const anio = hoy.getFullYear()
  const mes = String(hoy.getMonth() + 1).padStart(2, '0')
  const dia = String(hoy.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}
