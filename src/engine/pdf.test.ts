import { describe, expect, it } from 'vitest'
import { calcularLiquidacion } from './calculo'
import { generarPDF, resumenJornadaPdf } from './pdf'
import { resumenJornada } from './jornada'
import type { EntradaLiquidacion } from './types'

function crearEntrada(contrato: Partial<EntradaLiquidacion['contrato']> = {}): EntradaLiquidacion {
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
      ...contrato,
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
    },
    anioParametros: 2026,
  }
}

describe('PDF de liquidación', () => {
  it('omite la etiqueta "mínimo proporcional" del resumen de jornada', () => {
    const casos: Array<Partial<EntradaLiquidacion['contrato']>> = [
      { modalidadJornada: 'parcial', horasSemanales: 20, salarioEsMinimo: true },
      { modalidadJornada: 'por_dias', valorDia: 0, diasSemana: 3, salarioEsMinimo: true },
      {
        modalidadJornada: 'por_horas',
        valorHora: 0,
        horasSemanales: 24,
        diasSemana: 4,
        salarioEsMinimo: true,
      },
    ]

    for (const contrato of casos) {
      const entrada = crearEntrada(contrato)
      const interfaz = resumenJornada(entrada.contrato, entrada.anioParametros)
      const pdf = resumenJornadaPdf(entrada.contrato, entrada.anioParametros)
      expect(interfaz).toContain('mínimo proporcional')
      expect(pdf).not.toContain('mínimo proporcional')
      expect(pdf?.length).toBeGreaterThan(10)
    }
  })

  it('no imprime alertas ni textos de alcance en el documento final', () => {
    const entrada = crearEntrada({
      modalidadJornada: 'por_horas',
      valorHora: 8_000,
      horasSemanales: 20,
      diasSemana: 5,
    })
    const resultado = calcularLiquidacion(entrada)
    // El caso sí genera alertas en la interfaz (tarifa baja y seguridad social).
    expect(resultado.advertencias.some((aviso) => aviso.includes('por debajo del mínimo proporcional'))).toBe(true)
    expect(resultado.advertencias.some((aviso) => aviso.includes('seguridad social'))).toBe(true)

    const textoPdf = generarPDF(resultado).output()
    for (const prohibido of [
      'por debajo',
      'mínimo proporcional',
      'No cubre',
      'reglas especiales',
      'Herramienta de estimación',
      'Advertencias',
      'seguridad social',
    ]) {
      expect(textoPdf, `el PDF no debe contener "${prohibido}"`).not.toContain(prohibido)
    }
    expect(textoPdf).toContain('Ana Pérez')
    expect(textoPdf).toContain('Parámetros aplicados')
  })
})
