import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { calcularLiquidacion } from './calculo'
import { sumarDias } from './fechas'
import type { EntradaLiquidacion } from './types'
import { validarEntrada } from './validacion'

function crearEntrada(
  parcial: {
    empleado?: Partial<EntradaLiquidacion['empleado']>
    contrato?: Partial<EntradaLiquidacion['contrato']>
    terminacion?: Partial<EntradaLiquidacion['terminacion']>
    anioParametros?: number
  } = {},
): EntradaLiquidacion {
  return {
    empleado: { nombre: 'Ana Pérez', documento: '123456', ...parcial.empleado },
    contrato: {
      tipo: 'indefinido',
      fechaIngreso: '2026-01-01',
      fechaRetiro: '2026-12-31',
      fechaFinContrato: '',
      tipoSalario: 'fijo',
      salarioBasico: 1_750_905,
      promedioVariable: 0,
      recibeAuxilioTransporte: true,
      salarioEsMinimo: false,
      ...parcial.contrato,
    },
    terminacion: {
      motivo: 'renuncia',
      diasVacacionesDisfrutados: 0,
      diasSalarioPendiente: 0,
      cesantiasConsignadasHasta: '',
      ultimoPagoPrima: '',
      primaJunioPagada: false,
      incluirSancionMora: false,
      fechaPagoLiquidacion: '',
      otrasDeducciones: 0,
      retencionFuente: 0,
      ...parcial.terminacion,
    },
    anioParametros: parcial.anioParametros ?? 2026,
  }
}

function concepto(resultado: ReturnType<typeof calcularLiquidacion>, id: string) {
  return resultado.conceptos.find((item) => item.id === id)
}

describe('liquidación definitiva', () => {
  it('calcula un año completo con salario mínimo 2026 y auxilio de transporte', () => {
    const resultado = calcularLiquidacion(crearEntrada())

    expect(resultado.diasTotales).toBe(360)
    expect(resultado.auxilioAplica).toBe(true)
    expect(resultado.basePrestaciones).toBe(2_000_000)

    expect(concepto(resultado, 'cesantias')?.valor).toBe(2_000_000)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(240_000)
    expect(concepto(resultado, 'prima')?.valor).toBe(1_000_000)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(875_453)
    expect(resultado.totalDevengado).toBe(4_115_453)
    expect(resultado.netoPagar).toBe(4_115_453)
  })

  it('liquida sin auxilio de transporte cuando el usuario lo desactiva (salario mínimo)', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { salarioEsMinimo: true, recibeAuxilioTransporte: false },
      }),
    )

    expect(resultado.diasTotales).toBe(360)
    expect(resultado.auxilioAplica).toBe(false)
    expect(resultado.auxilio).toBe(0)
    expect(resultado.basePrestaciones).toBe(1_750_905)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_750_905)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(210_109)
    expect(concepto(resultado, 'prima')?.valor).toBe(875_453)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(875_453)
    expect(
      resultado.advertencias.some((aviso) => aviso.includes('Auxilio de transporte desactivado')),
    ).toBe(true)
  })

  it('liquida salario mínimo por año (2024 completo, año bisiesto)', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2024-01-01',
          fechaRetiro: '2024-12-31',
          salarioEsMinimo: true,
        },
      }),
    )

    expect(resultado.diasTotales).toBe(360)
    expect(resultado.salarioOrdinario).toBe(1_300_000)
    expect(resultado.auxilio).toBe(162_000)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_462_000)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(175_440)
    expect(concepto(resultado, 'prima')?.valor).toBe(731_000)
    expect(concepto(resultado, 'cesantias')?.detalle?.length).toBe(1)
  })

  it('liquida salario mínimo segmentando por año (2024-2025)', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2024-01-01',
          fechaRetiro: '2025-12-31',
          salarioEsMinimo: true,
        },
      }),
    )

    expect(resultado.diasTotales).toBe(720)
    expect(resultado.salarioOrdinario).toBe(1_423_500) // SMMLV del año de retiro
    expect(concepto(resultado, 'cesantias')?.valor).toBe(3_085_500)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(370_260)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(1_423_500)
    expect(concepto(resultado, 'cesantias')?.detalle?.length).toBe(2)
  })

  it('liquida salario no mínimo segmentando por año (jul-2025 a dic-2026)', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-07-01',
          fechaRetiro: '2026-12-31',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
      }),
    )

    expect(resultado.diasTotales).toBe(540)
    // Cesantías por año; los intereses se causan por año (no sobre el total × total).
    expect(concepto(resultado, 'cesantias')?.valor).toBe(3_000_000)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(300_000)
    expect(concepto(resultado, 'cesantias')?.detalle?.length).toBe(2)
  })

  it('excluye la prima de junio cuando ya está pagada (retiro en primer semestre)', () => {
    const contrato = {
      fechaIngreso: '2025-07-01',
      fechaRetiro: '2026-06-30',
      salarioBasico: 2_000_000,
      recibeAuxilioTransporte: false,
    }

    const sinCheck = calcularLiquidacion(crearEntrada({ contrato }))
    const conCheck = calcularLiquidacion(
      crearEntrada({ contrato, terminacion: { primaJunioPagada: true } }),
    )

    expect(concepto(sinCheck, 'prima')?.valor).toBe(1_000_000)
    expect(concepto(conCheck, 'prima')?.valor).toBe(0)
  })

  it('liquida la prima semestral por defecto y la anual por los 360 días del año', () => {
    const contrato = {
      fechaIngreso: '2026-01-01',
      fechaRetiro: '2026-12-31',
      salarioBasico: 2_000_000,
      recibeAuxilioTransporte: false,
    }

    const semestral = calcularLiquidacion(crearEntrada({ contrato }))
    const anual = calcularLiquidacion(
      crearEntrada({ contrato, terminacion: { modoPrima: 'anual' } }),
    )

    expect(concepto(semestral, 'prima')?.dias).toBe(180)
    expect(concepto(semestral, 'prima')?.valor).toBe(1_000_000)
    expect(concepto(anual, 'prima')?.dias).toBe(360)
    expect(concepto(anual, 'prima')?.valor).toBe(2_000_000)
    expect(concepto(anual, 'prima')?.nota).toContain('anual')
  })

  it('liquida la prima anual por los días trabajados cuando el ingreso es posterior al 1 de enero', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2026-03-15',
          fechaRetiro: '2026-12-31',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { modoPrima: 'anual' },
      }),
    )

    expect(concepto(resultado, 'prima')?.dias).toBe(285)
    expect(concepto(resultado, 'prima')?.valor).toBe(1_583_333)
  })

  it('liquida la prima por todo el vínculo laboral cuando nunca se pagó', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-07-01',
          fechaRetiro: '2026-12-31',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { modoPrima: 'todo' },
      }),
    )

    expect(concepto(resultado, 'prima')?.dias).toBe(540)
    expect(concepto(resultado, 'prima')?.valor).toBe(3_000_000)
    expect(concepto(resultado, 'prima')?.detalle?.length).toBe(2)
    expect(concepto(resultado, 'prima')?.nota).toContain('vínculo')
  })

  it('liquida la prima desde el día siguiente al último pago informado', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-01-01',
          fechaRetiro: '2026-06-30',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { modoPrima: 'ultimo_pago', ultimoPagoPrima: '2025-12-31' },
      }),
    )

    expect(concepto(resultado, 'prima')?.dias).toBe(180)
    expect(concepto(resultado, 'prima')?.valor).toBe(1_000_000)
    expect(concepto(resultado, 'prima')?.nota).toContain('2025-12-31')
  })

  it('advierte que solo se liquidó la prima del semestre actual', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-07-01',
          fechaRetiro: '2026-06-30',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
      }),
    )

    expect(
      resultado.advertencias.some((aviso) =>
        aviso.includes('Solo se liquida la prima del semestre actual'),
      ),
    ).toBe(true)
  })

  it('ignora la marca de prima de junio pagada fuera del modo semestral', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-07-01',
          fechaRetiro: '2026-06-30',
          salarioBasico: 2_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { modoPrima: 'todo', primaJunioPagada: true },
      }),
    )

    expect(concepto(resultado, 'prima')?.dias).toBe(360)
    expect(
      resultado.advertencias.some((aviso) => aviso.includes('solo aplica en modo semestral')),
    ).toBe(true)
  })

  it('no incluye auxilio de transporte por encima de 2 SMMLV', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { salarioBasico: 4_000_000 },
        terminacion: { ultimoPagoPrima: '2025-12-31' },
      }),
    )

    expect(resultado.auxilioAplica).toBe(false)
    expect(resultado.basePrestaciones).toBe(4_000_000)
    expect(resultado.auxilio).toBe(0)
  })

  it('calcula despido sin justa causa con menos de un año', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaRetiro: '2026-06-30',
          salarioBasico: 4_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { motivo: 'despido_sin_justa', ultimoPagoPrima: '2025-12-31' },
      }),
    )

    expect(resultado.diasTotales).toBe(180)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(2_000_000)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(120_000)
    expect(concepto(resultado, 'prima')?.valor).toBe(2_000_000)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(1_000_000)
    expect(concepto(resultado, 'indemnizacion')?.valor).toBe(2_000_000)
    expect(resultado.totalDevengado).toBe(7_120_000)
  })

  it('aplica la tabla de 20/15 días para salarios de 10 SMMLV o más', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2025-01-01',
          fechaRetiro: '2026-12-31',
          salarioBasico: 20_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { motivo: 'despido_sin_justa', ultimoPagoPrima: '2026-06-30' },
      }),
    )

    const indemnizacion = concepto(resultado, 'indemnizacion')
    expect(indemnizacion?.dias).toBeCloseTo(35, 2)
    expect(indemnizacion?.valor).toBe(23_333_333)
  })

  it('calcula contrato a término fijo terminado antes del vencimiento', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          tipo: 'fijo',
          fechaIngreso: '2026-01-01',
          fechaRetiro: '2026-06-30',
          fechaFinContrato: '2026-12-31',
          salarioBasico: 3_000_000,
        },
        terminacion: { motivo: 'despido_sin_justa', ultimoPagoPrima: '2026-06-30' },
      }),
    )

    expect(concepto(resultado, 'indemnizacion')?.dias).toBe(184)
    expect(concepto(resultado, 'indemnizacion')?.valor).toBe(18_400_000)
  })

  it('usa el mínimo de 15 días para contrato por obra o labor', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { tipo: 'obra', salarioBasico: 3_000_000 },
        terminacion: { motivo: 'despido_sin_justa' },
      }),
    )

    expect(concepto(resultado, 'indemnizacion')?.dias).toBe(15)
    expect(concepto(resultado, 'indemnizacion')?.valor).toBe(1_500_000)
  })

  it('no paga indemnización en renuncia, mutuo acuerdo o justa causa', () => {
    for (const motivo of ['renuncia', 'mutuo_acuerdo', 'despido_con_justa'] as const) {
      const resultado = calcularLiquidacion(crearEntrada({ terminacion: { motivo } }))
      expect(concepto(resultado, 'indemnizacion')).toBeUndefined()
    }
  })

  it('liquida solo vacaciones, salario e indemnización en salario integral', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          tipoSalario: 'integral',
          salarioBasico: 25_000_000,
          recibeAuxilioTransporte: false,
        },
        terminacion: { motivo: 'despido_sin_justa' },
      }),
    )

    expect(resultado.esIntegral).toBe(true)
    expect(concepto(resultado, 'cesantias')).toBeUndefined()
    expect(concepto(resultado, 'intereses_cesantias')).toBeUndefined()
    expect(concepto(resultado, 'prima')).toBeUndefined()
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(9_615_385)
    expect(concepto(resultado, 'indemnizacion')?.valor).toBe(16_666_667)
    expect(resultado.totalDevengado).toBe(26_282_052)
  })

  it('excluye cesantías ya consignadas y prima ya pagada', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { fechaRetiro: '2026-06-30', salarioBasico: 3_000_000 },
        terminacion: {
          cesantiasConsignadasHasta: '2025-12-31',
          ultimoPagoPrima: '2026-03-31',
        },
      }),
    )

    expect(concepto(resultado, 'cesantias')?.dias).toBe(180)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_624_548)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(97_473)
    expect(concepto(resultado, 'prima')?.dias).toBe(90)
    expect(concepto(resultado, 'prima')?.valor).toBe(812_274)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(750_000)
    expect(resultado.totalDevengado).toBe(3_284_295)
  })

  it('calcula salario y auxilio pendientes con sus deducciones', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { salarioBasico: 2_000_000 },
        terminacion: { diasSalarioPendiente: 15, ultimoPagoPrima: '2025-12-31' },
      }),
    )

    expect(concepto(resultado, 'salario_pendiente')?.valor).toBe(1_000_000)
    expect(concepto(resultado, 'auxilio_pendiente')?.valor).toBe(124_548)

    const salud = resultado.deducciones.find((item) => item.id === 'salud')
    const pension = resultado.deducciones.find((item) => item.id === 'pension')
    expect(salud?.valor).toBe(40_000)
    expect(pension?.valor).toBe(40_000)
    expect(resultado.totalDeducciones).toBe(80_000)
  })

  it('calcula la sanción por mora y la limita a 720 días', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { fechaRetiro: '2026-01-31', salarioBasico: 2_000_000 },
        terminacion: {
          incluirSancionMora: true,
          fechaPagoLiquidacion: '2026-03-02',
        },
      }),
    )

    const sancion = concepto(resultado, 'sancion_mora')
    expect(sancion?.dias).toBe(30)
    expect(sancion?.valor).toBe(2_000_000)

    const larga = calcularLiquidacion(
      crearEntrada({
        contrato: { fechaIngreso: '2020-01-01', fechaRetiro: '2020-01-31' },
        terminacion: {
          incluirSancionMora: true,
          fechaPagoLiquidacion: '2026-01-01',
        },
        anioParametros: 2020,
      }),
    )
    expect(concepto(larga, 'sancion_mora')?.dias).toBe(720)
  })

  it('calcula vacaciones de salario integral sobre la base dividida por 1.3', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { tipoSalario: 'integral', salarioBasico: 13 * 1_750_905 },
        terminacion: { motivo: 'despido_sin_justa' },
      }),
    )

    // La base de vacaciones del integral es integral ÷ (1 + 30 %).
    expect(resultado.baseVacaciones).toBe(17_509_050)
    expect(concepto(resultado, 'vacaciones')?.base).toBe(17_509_050)
  })

  it('cuenta los meses parciales con convención 30/360 (15/03 a 30/06 = 105 días)', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          fechaIngreso: '2026-03-15',
          fechaRetiro: '2026-06-30',
          salarioBasico: 3_000_000,
          recibeAuxilioTransporte: false,
        },
      }),
    )

    expect(resultado.diasTotales).toBe(105)
    expect(concepto(resultado, 'cesantias')?.dias).toBe(105)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(875_000)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(30_625)
    expect(concepto(resultado, 'prima')?.dias).toBe(105)
    expect(concepto(resultado, 'prima')?.valor).toBe(875_000)
    expect(concepto(resultado, 'vacaciones')?.dias).toBe(4.38)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(437_500)
  })

  it('lanza error con fechas inválidas', () => {    expect(() =>
      calcularLiquidacion(
        crearEntrada({ contrato: { fechaRetiro: '2025-12-31' } }),
      ),
    ).toThrow()
  })
})

describe('validación', () => {
  it('acepta una entrada completa', () => {
    expect(validarEntrada(crearEntrada()).ok).toBe(true)
  })

  it('rechaza nombre vacío y fechas inválidas', () => {
    const validacion = validarEntrada(
      crearEntrada({
        empleado: { nombre: '   ' },
        contrato: { fechaIngreso: '2026-02-30' },
      }),
    )

    expect(validacion.ok).toBe(false)
    expect(validacion.errores.map((error) => error.campo)).toEqual(
      expect.arrayContaining(['nombre', 'fechaIngreso']),
    )
  })

  it('exige fecha de fin en contrato a término fijo', () => {
    const validacion = validarEntrada(
      crearEntrada({ contrato: { tipo: 'fijo', fechaFinContrato: '' } }),
    )

    expect(validacion.ok).toBe(false)
    expect(validacion.errores.some((error) => error.campo === 'fechaFinContrato')).toBe(true)
  })

  it('rechaza fechas de retiro anteriores al ingreso', () => {
    const validacion = validarEntrada(
      crearEntrada({ contrato: { fechaRetiro: '2025-12-31' } }),
    )

    expect(validacion.ok).toBe(false)
  })

  it('exige fecha de último pago en el modo «desde último pago»', () => {
    const sinFecha = validarEntrada(
      crearEntrada({ terminacion: { modoPrima: 'ultimo_pago', ultimoPagoPrima: '' } }),
    )
    const conFecha = validarEntrada(
      crearEntrada({
        terminacion: { modoPrima: 'ultimo_pago', ultimoPagoPrima: '2025-12-31' },
      }),
    )

    expect(sinFecha.ok).toBe(false)
    expect(sinFecha.errores.some((error) => error.campo === 'ultimoPagoPrima')).toBe(true)
    expect(conFecha.ok).toBe(true)
  })
})

describe('propiedades del motor', () => {
  it('el neto siempre cuadra y ningún concepto es negativo', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 1_000_000, max: 30_000_000 }),
        fc.constantFrom('indefinido', 'fijo', 'obra'),
        fc.constantFrom('renuncia', 'despido_sin_justa', 'despido_con_justa', 'mutuo_acuerdo'),
        fc.boolean(),
        (dias, salario, tipo, motivo, auxilio) => {
          const fechaRetiro = sumarDias('2020-01-01', dias)
          const entrada = crearEntrada({
            contrato: {
              tipo,
              fechaIngreso: '2020-01-01',
              fechaRetiro,
              fechaFinContrato: tipo === 'fijo' ? sumarDias(fechaRetiro, 180) : '',
              salarioBasico: salario,
              recibeAuxilioTransporte: auxilio,
            },
            terminacion: { motivo, ultimoPagoPrima: '2020-01-01' },
            anioParametros: 2026,
          })

          const resultado = calcularLiquidacion(entrada)

          expect(resultado.netoPagar).toBe(
            resultado.totalDevengado - resultado.totalDeducciones,
          )
          expect(resultado.diasTotales).toBeGreaterThan(0)
          expect(resultado.conceptos.every((item) => item.valor >= 0)).toBe(true)
          expect(resultado.deducciones.every((item) => item.valor >= 0)).toBe(true)
        },
      ),
      { numRuns: 100 },
    )
  })
})
