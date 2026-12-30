import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatearFecha } from './fechas'
import { formatCOP, formatDias } from './formato'
import { modalidadDe, resumenJornada } from './jornada'
import type { ResultadoLiquidacion } from './types'
import type { DatosEmpresa } from '../lib/empresa'

const TEAL: [number, number, number] = [15, 118, 110]
const SLATE: [number, number, number] = [15, 23, 42]
const MUTED: [number, number, number] = [71, 85, 105]
const LINE: [number, number, number] = [226, 232, 240]
const SOFT: [number, number, number] = [248, 250, 252]

function slug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

function finalY(doc: jsPDF, fallback: number): number {
  const conTabla = doc as unknown as { lastAutoTable?: { finalY: number } }
  return conTabla.lastAutoTable?.finalY ?? fallback
}

function proporcionImagen(doc: jsPDF, dataUrl: string): number {
  try {
    const props = doc.getImageProperties(dataUrl) as { width?: number; height?: number }
    if (props?.width && props?.height) return props.width / props.height
  } catch {
    // Sin propiedades de imagen: se asume proporción 1:1.
  }
  return 1
}

/**
 * Resumen de jornada para el PDF: es un documento que se entrega al trabajador,
 * así que se omite la etiqueta "mínimo proporcional" (la interfaz sí la muestra).
 */
export function resumenJornadaPdf(
  contrato: ResultadoLiquidacion['entrada']['contrato'],
  anio: number,
): string | null {
  const resumen = resumenJornada(contrato, anio)
  if (!resumen) return null
  return resumen
    .replace(' · salario mínimo proporcional', '')
    .replace(': mínimo proporcional · ', ': ')
}

export function generarPDF(
  resultado: ResultadoLiquidacion,
  empresa?: DatosEmpresa | null,
): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const margen = 14
  const anchoUtil = 210 - margen * 2
  const { entrada, parametros } = resultado

  doc.setFillColor(...TEAL)
  doc.rect(0, 0, 210, 30, 'F')
  doc.setTextColor(255, 255, 255)

  const nombreEmpresa = empresa?.razonSocial?.trim() || ''
  const lineaEmpresa = empresa?.nit?.trim()
    ? `${nombreEmpresa} · NIT ${empresa.nit.trim()}`
    : nombreEmpresa

  let tituloX = margen
  if (empresa?.logo) {
    const proporcion = proporcionImagen(doc, empresa.logo)
    const altoLogo = 16
    const anchoLogo = Math.min(28, altoLogo * proporcion)
    try {
      doc.addImage(empresa.logo, 'PNG', margen, 7, anchoLogo, altoLogo)
      tituloX = margen + anchoLogo + 4
    } catch {
      tituloX = margen
    }
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('Liquidación laboral', tituloX, 14)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.text(lineaEmpresa || 'Liquida Laboral · Colombia', tituloX, 21)
  doc.text(`Generado: ${formatearFecha(new Date().toISOString().slice(0, 10))}`, 196, 21, {
    align: 'right',
  })

  doc.setTextColor(...SLATE)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text(entrada.empleado.nombre || 'Trabajador sin nombre', margen, 40)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...MUTED)

  const datosIzquierda = [
    `Documento: ${entrada.empleado.documento || '—'}`,
    `Contrato: ${entrada.contrato.tipo}`,
    `Ingreso: ${formatearFecha(entrada.contrato.fechaIngreso)}`,
    `Retiro: ${formatearFecha(entrada.contrato.fechaRetiro)}`,
    `Días liquidados: ${resultado.diasTotales} (${formatDias(resultado.aniosEquivalentes)} años)`,
  ]

  // La leyenda de parámetros (SMMLV, auxilio, UVT y fuente) solo se imprime
  // en tiempo completo; en medio tiempo, por días y por horas se omite.
  const incluirParametros = modalidadDe(entrada.contrato) === 'completa'
  const datosDerecha = [
    `Salario base: ${formatCOP(resultado.salarioOrdinario)}`,
    `Auxilio de transporte: ${formatCOP(resultado.auxilio)}`,
    `Tipo de salario: ${entrada.contrato.tipoSalario}`,
    `Motivo: ${entrada.terminacion.motivo.replace(/_/g, ' ')}`,
    ...(incluirParametros ? [`SMMLV ${parametros.anio}: ${formatCOP(parametros.smmlv)}`] : []),
  ]

  datosIzquierda.forEach((linea, indice) => {
    doc.text(linea, margen, 46 + indice * 4.5)
  })
  datosDerecha.forEach((linea, indice) => {
    doc.text(linea, margen + anchoUtil / 2, 46 + indice * 4.5)
  })

  const resumen = resumenJornadaPdf(entrada.contrato, parametros.anio)
  let y = 72
  if (resumen) {
    const lineasJornada = doc.splitTextToSize(`Jornada: ${resumen}`, anchoUtil) as string[]
    doc.setFontSize(8)
    lineasJornada.forEach((linea, indice) => {
      doc.text(linea, margen, 67 + indice * 4)
    })
    y = 67 + lineasJornada.length * 4 + 4
  }

  const tieneHoras = resultado.conceptos.some((concepto) => concepto.unidad === 'horas')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...TEAL)
  doc.text('Devengos', margen, y)
  y += 3

  autoTable(doc, {
    startY: y,
    head: [
      [
        'Concepto',
        'Base',
        tieneHoras ? 'Días / Horas' : 'Días',
        'Fórmula',
        'Valor',
        'Norma',
      ],
    ],
    body: resultado.conceptos.map((concepto) => [
      concepto.nombre +
        (concepto.detalle
          ? '\n' + concepto.detalle.map((linea) => `· ${linea}`).join('\n')
          : ''),
      formatCOP(concepto.base),
      concepto.unidad === 'horas'
        ? `${formatDias(concepto.dias)} h`
        : formatDias(concepto.dias),
      concepto.formula,
      formatCOP(concepto.valor),
      concepto.norma,
    ]),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.4,
      textColor: SLATE,
      lineColor: LINE,
      lineWidth: 0.1,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: TEAL,
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 8.8,
    },
    alternateRowStyles: { fillColor: SOFT },
    columnStyles: {
      0: { cellWidth: 42 },
      1: { cellWidth: 23, halign: 'right' },
      2: { cellWidth: 15, halign: 'right' },
      3: { cellWidth: 43 },
      4: { cellWidth: 26, halign: 'right' },
      5: { cellWidth: 33 },
    },
    margin: { left: margen, right: margen },
  })

  y = finalY(doc, y) + 7

  if (resultado.deducciones.length > 0) {
    if (y > 235) {
      doc.addPage()
      y = 20
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...TEAL)
    doc.text('Deducciones', margen, y)
    y += 3

    autoTable(doc, {
      startY: y,
      head: [['Concepto', 'Base', 'Fórmula', 'Valor', 'Norma']],
      body: resultado.deducciones.map((deduccion) => [
        deduccion.nombre,
        formatCOP(deduccion.base),
        deduccion.formula,
        formatCOP(deduccion.valor),
        deduccion.norma,
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        textColor: SLATE,
        lineColor: LINE,
        lineWidth: 0.1,
      },
      headStyles: { fillColor: [190, 24, 93], textColor: 255, fontSize: 8.8 },
      alternateRowStyles: { fillColor: SOFT },
      columnStyles: {
        0: { cellWidth: 55 },
        1: { cellWidth: 30, halign: 'right' },
        2: { cellWidth: 50 },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 22 },
      },
      margin: { left: margen, right: margen },
    })

    y = finalY(doc, y) + 7
  }

  if (y > 225) {
    doc.addPage()
    y = 20
  }

  doc.setFillColor(240, 253, 250)
  doc.setDrawColor(...TEAL)
  doc.roundedRect(margen, y, anchoUtil, 26, 2, 2, 'FD')

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...MUTED)
  doc.text('Total devengado', margen + 5, y + 7)
  doc.text('Total deducciones', margen + 5, y + 13)
  doc.text('Neto a pagar', margen + 5, y + 21)

  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...SLATE)
  doc.setFontSize(9)
  doc.text(formatCOP(resultado.totalDevengado), 196, y + 7, { align: 'right' })
  doc.text(formatCOP(resultado.totalDeducciones), 196, y + 13, { align: 'right' })
  doc.setFontSize(13)
  doc.setTextColor(...TEAL)
  doc.text(formatCOP(resultado.netoPagar), 196, y + 21, { align: 'right' })

  y += 33

  if (incluirParametros) {
    if (y > 250) {
      doc.addPage()
      y = 20
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...SLATE)
    doc.text('Parámetros aplicados', margen, y)
    y += 4
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...MUTED)
    const parametrosTexto = `SMMLV ${parametros.anio}: ${formatCOP(
      parametros.smmlv,
    )} · Auxilio: ${formatCOP(parametros.auxilioTransporte)} · Fuente: ${parametros.fuente}`
    doc.text(doc.splitTextToSize(parametrosTexto, anchoUtil), margen, y)
    y += 8
  }

  if (
    empresa &&
    (nombreEmpresa ||
      empresa.direccion.trim() ||
      empresa.ciudad.trim() ||
      empresa.telefono.trim() ||
      empresa.correo.trim())
  ) {
    if (y > 250) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...SLATE)
    doc.text('Emitido por', margen, y)
    y += 4
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...MUTED)
    const lineasEmpresa = [
      nombreEmpresa || undefined,
      empresa.nit.trim() ? `NIT: ${empresa.nit.trim()}` : undefined,
      [empresa.direccion.trim(), empresa.ciudad.trim()].filter(Boolean).join(' · ') || undefined,
      empresa.telefono.trim() ? `Teléfono: ${empresa.telefono.trim()}` : undefined,
      empresa.correo.trim() || undefined,
    ].filter((linea): linea is string => Boolean(linea))
    for (const linea of lineasEmpresa) {
      doc.text(linea, margen, y)
      y += 4
    }
    y += 4
  }

  // Firmas: espacio en blanco para firma manuscrita de ambas partes.
  if (y + 20 > 265) {
    doc.addPage()
    y = 20
  }

  const xFirmaIzq = margen
  const xFirmaDer = margen + anchoUtil / 2 + 8
  const anchoFirma = anchoUtil / 2 - 8
  const yLineaFirma = y + 8

  doc.setDrawColor(...SLATE)
  doc.setLineWidth(0.3)
  doc.line(xFirmaIzq, yLineaFirma, xFirmaIzq + anchoFirma, yLineaFirma)
  doc.line(xFirmaDer, yLineaFirma, xFirmaDer + anchoFirma, yLineaFirma)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...SLATE)
  doc.text('Firma Empleador', xFirmaIzq + anchoFirma / 2, yLineaFirma + 6, {
    align: 'center',
  })
  doc.text('Firma Empleado', xFirmaDer + anchoFirma / 2, yLineaFirma + 6, {
    align: 'center',
  })

  const totalPaginas = doc.getNumberOfPages()
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) {
    doc.setPage(pagina)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(148, 163, 184)
    doc.text(
      `Liquida Laboral · Documento de estimación · Página ${pagina} de ${totalPaginas}`,
      105,
      290,
      { align: 'center' },
    )
  }

  return doc
}

export function descargarPDF(
  resultado: ResultadoLiquidacion,
  empresa?: DatosEmpresa | null,
): void {
  const doc = generarPDF(resultado, empresa)
  const nombre = `liquidacion-${slug(resultado.entrada.empleado.nombre || 'trabajador')}-${
    resultado.entrada.contrato.fechaRetiro
  }.pdf`
  doc.save(nombre)
}
