import { describe, expect, it } from 'vitest'
import { calcularLiquidacion } from './calculo'
import {
  FORMULARIO_INICIAL,
  aEntrada,
  formularioDesdeEntrada,
  normalizarFormulario,
} from './formulario'
import {
  ETIQUETAS_MODALIDAD,
  factorAuxilioJornada,
  factorJornada,
  jornadaMaximaSemanal,
  minimoProporcional,
  modalidadDe,
  resumenJornada,
  salarioMensualEquivalente,
} from './jornada'
import { getParametros } from './parametros'
import type { EntradaLiquidacion } from './types'
import { validarEntrada } from './validacion'

function crearEntrada(
  parcial: {
    contrato?: Partial<EntradaLiquidacion['contrato']>
    terminacion?: Partial<EntradaLiquidacion['terminacion']>
    anioParametros?: number
  } = {},
): EntradaLiquidacion {
  return {
    empleado: { nombre: 'Ana Pérez', documento: '123456' },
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

describe('helpers de jornada', () => {
  it('aplica la reducción gradual de la jornada máxima semanal', () => {
    expect(jornadaMaximaSemanal('2022-01-01')).toBe(48)
    expect(jornadaMaximaSemanal('2023-07-14')).toBe(48)
    expect(jornadaMaximaSemanal('2023-07-15')).toBe(47)
    expect(jornadaMaximaSemanal('2024-07-15')).toBe(46)
    expect(jornadaMaximaSemanal('2025-07-15')).toBe(44)
    expect(jornadaMaximaSemanal('2026-07-15')).toBe(42)
  })

  it('trata entradas antiguas o inválidas como tiempo completo', () => {
    expect(modalidadDe(crearEntrada().contrato)).toBe('completa')
    expect(
      modalidadDe({ ...crearEntrada().contrato, modalidadJornada: 'otra' as never }),
    ).toBe('completa')
    expect(ETIQUETAS_MODALIDAD).toEqual({
      completa: 'Tiempo completo',
      parcial: 'Medio tiempo',
      por_dias: 'Por días',
      por_horas: 'Por horas',
    })
    expect(resumenJornada(crearEntrada().contrato)).toBeNull()
  })

  it('calcula factores de jornada y de auxilio', () => {
    const parcial = crearEntrada({
      contrato: { modalidadJornada: 'parcial', horasSemanales: 20 },
    })
    expect(factorJornada(parcial.contrato, 2026)).toBeCloseTo(20 / 42)
    expect(factorAuxilioJornada(parcial.contrato)).toBe(1)

    const porDias = crearEntrada({
      contrato: { modalidadJornada: 'por_dias', diasSemana: 3, horasPorDia: 8 },
    })
    expect(factorJornada(porDias.contrato, 2026)).toBeCloseTo(24 / 42)
    expect(factorAuxilioJornada(porDias.contrato)).toBeCloseTo(3 / 5)

    const porHoras = crearEntrada({
      contrato: { modalidadJornada: 'por_horas', horasSemanales: 20, diasSemana: 6 },
    })
    expect(factorJornada(porHoras.contrato, 2026)).toBeCloseTo(20 / 42)
    expect(factorAuxilioJornada(porHoras.contrato)).toBe(1)
  })

  it('convierte tarifas a salario mensual equivalente y calcula mínimos proporcionales', () => {
    const p = getParametros(2026)
    const porDias = crearEntrada({
      contrato: { modalidadJornada: 'por_dias', valorDia: 100_000, diasSemana: 3, horasPorDia: 8 },
    })
    expect(salarioMensualEquivalente(porDias.contrato, p)).toBe(1_300_000)

    const porHoras = crearEntrada({
      contrato: { modalidadJornada: 'por_horas', valorHora: 12_000, horasSemanales: 20 },
    })
    expect(salarioMensualEquivalente(porHoras.contrato, p)).toBe(1_040_000)

    const minimosHoras = minimoProporcional(porHoras.contrato, p)
    expect(minimosHoras.hora).toBeCloseTo(p.smmlv / (42 * (52 / 12)))
    expect(minimosHoras.mes).toBeCloseTo(p.smmlv * (20 / 42))

    const minimosDias = minimoProporcional(porDias.contrato, p)
    expect(minimosDias.dia).toBeCloseTo(minimosHoras.hora * 8)
    expect(minimosDias.mes).toBeCloseTo(p.smmlv * (24 / 42))
  })

  it('en salario mínimo usa el SMMLV proporcional a la jornada', () => {
    const p = getParametros(2026)
    const parcial = crearEntrada({
      contrato: {
        modalidadJornada: 'parcial',
        horasSemanales: 20,
        salarioEsMinimo: true,
      },
    })
    expect(salarioMensualEquivalente(parcial.contrato, p)).toBe(Math.round(p.smmlv * (20 / 42)))
  })
})

describe('liquidación por modalidad de jornada', () => {
  it('medio tiempo: usa salario mensual real y auxilio completo', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: { modalidadJornada: 'parcial', horasSemanales: 20, salarioBasico: 1_000_000 },
      }),
    )

    expect(resultado.salarioOrdinario).toBe(1_000_000)
    expect(resultado.auxilio).toBe(249_095)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_249_095)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(149_891)
    expect(concepto(resultado, 'prima')?.valor).toBe(624_548)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(500_000)
    expect(resultado.advertencias.some((aviso) => aviso.includes('seguridad social'))).toBe(true)
    expect(resumenJornada(resultado.entrada.contrato, 2026)).toContain('20 h/semana')
  })

  it('medio tiempo con salario mínimo usa el SMMLV proporcional a las horas', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'parcial',
          horasSemanales: 20,
          salarioEsMinimo: true,
        },
      }),
    )

    expect(resultado.salarioOrdinario).toBe(833_764)
    expect(resultado.auxilio).toBe(249_095)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_082_859)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(129_943)
    expect(concepto(resultado, 'prima')?.valor).toBe(541_430)
  })

  it('por días: equivalencia mensual, auxilio proporcional y pendiente a valor día', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'por_dias',
          valorDia: 100_000,
          diasSemana: 3,
          horasPorDia: 8,
        },
        terminacion: { diasSalarioPendiente: 4 },
      }),
    )

    expect(resultado.salarioOrdinario).toBe(1_300_000)
    expect(resultado.auxilio).toBe(149_457)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_449_457)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(173_935)
    expect(concepto(resultado, 'prima')?.valor).toBe(724_729)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(650_000)
    expect(concepto(resultado, 'salario_pendiente')?.valor).toBe(400_000)
    expect(concepto(resultado, 'salario_pendiente')?.unidad).toBeUndefined()
    expect(concepto(resultado, 'auxilio_pendiente')?.valor).toBe(19_928)
  })

  it('por horas: equivalencia mensual, pendiente en horas y auxilio proporcional por días', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'por_horas',
          valorHora: 12_000,
          horasSemanales: 20,
          diasSemana: 5,
        },
        terminacion: { horasPendientes: 10, diasSalarioPendiente: 2 },
      }),
    )

    expect(resultado.salarioOrdinario).toBe(1_040_000)
    expect(resultado.auxilio).toBe(249_095)
    expect(concepto(resultado, 'cesantias')?.valor).toBe(1_289_095)
    expect(concepto(resultado, 'intereses_cesantias')?.valor).toBe(154_691)
    expect(concepto(resultado, 'prima')?.valor).toBe(644_548)
    expect(concepto(resultado, 'vacaciones')?.valor).toBe(520_000)

    const pendiente = concepto(resultado, 'salario_pendiente')
    expect(pendiente?.valor).toBe(120_000)
    expect(pendiente?.dias).toBe(10)
    expect(pendiente?.unidad).toBe('horas')
    expect(concepto(resultado, 'auxilio_pendiente')?.valor).toBe(20_758)
    expect(resultado.advertencias.some((aviso) => aviso.includes('ignoraron los días'))).toBe(true)
  })

  it('por horas con salario mínimo no exige tarifa y liquida el pendiente a mínimo por hora', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'por_horas',
          horasSemanales: 20,
          diasSemana: 5,
          salarioEsMinimo: true,
        },
        terminacion: { horasPendientes: 10 },
      }),
    )

    expect(resultado.salarioOrdinario).toBe(833_764)
    expect(resultado.auxilio).toBe(249_095)
    expect(concepto(resultado, 'salario_pendiente')?.valor).toBe(96_204)
    expect(concepto(resultado, 'salario_pendiente')?.unidad).toBe('horas')
  })

  it('salario mínimo por días segmenta por año con el SMMLV y la jornada máxima de cada año', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'por_dias',
          fechaIngreso: '2024-01-01',
          fechaRetiro: '2026-12-31',
          diasSemana: 5,
          horasPorDia: 8,
          salarioEsMinimo: true,
          recibeAuxilioTransporte: false,
        },
        terminacion: { modoPrima: 'todo' },
      }),
    )

    const cesantias = concepto(resultado, 'cesantias')
    expect(cesantias?.detalle).toHaveLength(3)
    expect(cesantias?.valor).toBe(1_130_435 + 1_294_091 + 1_667_529)
    expect(concepto(resultado, 'prima')?.detalle).toHaveLength(3)
  })

  it('advierte si se elige salario integral en una jornada distinta a tiempo completo', () => {
    const resultado = calcularLiquidacion(
      crearEntrada({
        contrato: {
          modalidadJornada: 'parcial',
          horasSemanales: 20,
          salarioBasico: 2_000_000,
          tipoSalario: 'integral',
        },
      }),
    )

    expect(resultado.esIntegral).toBe(false)
    expect(concepto(resultado, 'cesantias')?.valor).toBeGreaterThan(0)
    expect(
      resultado.advertencias.some((aviso) =>
        aviso.includes('salario integral solo aplica a tiempo completo'),
      ),
    ).toBe(true)
  })
})

describe('validación y formulario por modalidad', () => {
  it('valida los campos propios de cada modalidad', () => {
    const porDiasSinTarifa = validarEntrada(
      crearEntrada({
        contrato: { modalidadJornada: 'por_dias', valorDia: 0, diasSemana: 5, horasPorDia: 8 },
      }),
    )
    expect(porDiasSinTarifa.ok).toBe(false)
    expect(porDiasSinTarifa.errores.some((error) => error.campo === 'valorDia')).toBe(true)

    const porHorasSinHoras = validarEntrada(
      crearEntrada({
        contrato: {
          modalidadJornada: 'por_horas',
          valorHora: 10_000,
          horasSemanales: 0,
          diasSemana: 5,
        },
      }),
    )
    expect(porHorasSinHoras.ok).toBe(false)
    expect(porHorasSinHoras.errores.some((error) => error.campo === 'horasSemanales')).toBe(true)

    const parcialValida = validarEntrada(
      crearEntrada({
        contrato: { modalidadJornada: 'parcial', horasSemanales: 20, salarioBasico: 900_000 },
      }),
    )
    expect(parcialValida.ok).toBe(true)
    expect(parcialValida.advertencias).toEqual([])

    const parcialBaja = validarEntrada(
      crearEntrada({
        contrato: { modalidadJornada: 'parcial', horasSemanales: 20, salarioBasico: 700_000 },
      }),
    )
    expect(
      parcialBaja.advertencias.some((aviso) => aviso.includes('mínimo proporcional')),
    ).toBe(true)
  })

  it('normaliza borradores antiguos y conserva la jornada en el viaje de ida y vuelta', () => {
    const viejo = normalizarFormulario({
      nombre: 'Ana',
      salarioBasico: '2000000',
      fechaIngreso: '2024-01-01',
    })
    expect(viejo.modalidadJornada).toBe('completa')
    expect(viejo.horasSemanales).toBe(FORMULARIO_INICIAL.horasSemanales)
    expect(viejo.horasPendientes).toBe('0')

    const formulario = {
      ...FORMULARIO_INICIAL,
      nombre: 'Ana',
      fechaIngreso: '2026-01-01',
      fechaRetiro: '2026-12-31',
      modalidadJornada: 'por_horas' as const,
      tipoSalario: 'integral' as const,
      valorHora: '12000',
      horasSemanales: '20',
      diasSemana: '5',
      horasPendientes: '7',
    }
    const entrada = aEntrada(formulario, 2026)
    expect(entrada.contrato.tipoSalario).toBe('fijo')
    expect(entrada.contrato.valorHora).toBe(12_000)
    expect(entrada.terminacion.horasPendientes).toBe(7)

    const vuelta = formularioDesdeEntrada(entrada)
    expect(vuelta.modalidadJornada).toBe('por_horas')
    expect(vuelta.valorHora).toBe('12000')
    expect(vuelta.horasPendientes).toBe('7')

    const antigua = crearEntrada()
    delete antigua.contrato.modalidadJornada
    delete antigua.terminacion.horasPendientes
    const desdeAntigua = formularioDesdeEntrada(antigua)
    expect(desdeAntigua.modalidadJornada).toBe('completa')
    expect(desdeAntigua.horasPendientes).toBe('0')
  })
})
