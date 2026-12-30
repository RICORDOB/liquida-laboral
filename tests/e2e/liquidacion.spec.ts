import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { CASO_VALIDO, calcular, llenarFormularioValido, prepararApp } from './helpers'

test.describe('Liquidación individual', () => {
  test.beforeEach(async ({ page }) => {
    await prepararApp(page)
  })

  test('muestra la vista previa en vivo al completar datos válidos', async ({ page }) => {
    await llenarFormularioValido(page)

    // El subtítulo del neto estimado solo aparece cuando ya hay preview calculado.
    await expect(page.getByText(/días liquidados/)).toBeVisible()
  })

  test('calcula y muestra el resultado final', async ({ page }) => {
    await llenarFormularioValido(page)
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(page.getByRole('heading', { name: CASO_VALIDO.nombre })).toBeVisible()
    await expect(page.getByText('Neto a pagar').first()).toBeVisible()
  })

  test('permite volver a editar desde el resultado', async ({ page }) => {
    await llenarFormularioValido(page)
    await calcular(page)

    await page.getByRole('button', { name: 'Editar' }).click()
    await expect(
      page.getByRole('heading', { name: 'Liquidación laboral' }),
    ).toBeVisible()
  })

  test('liquida la prima anual por los 360 días del año', async ({ page }) => {
    await page.getByLabel('Nombre completo').fill('Ana María Pérez')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByLabel('Salario básico mensual').fill('2000000')
    await page.getByLabel('Recibe auxilio de transporte').uncheck()

    await page.getByLabel('Periodo de prima a liquidar').selectOption('anual')
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(
      page.getByText(/Periodo anual por acuerdo entre las partes/).filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText('Prima de servicios').filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText('Arts. 306 a 308 CST').filter({ visible: true }).first(),
    ).toBeVisible()
    // Total devengado: cesantías 2M + intereses 240k + prima 2M + vacaciones 1M.
    await expect(
      page.getByText(/\$\s*5\.240\.000/).filter({ visible: true }).first(),
    ).toBeVisible()
  })

  test('liquida medio tiempo con salario mensual real y horas semanales', async ({ page }) => {
    await page.getByLabel('Nombre completo').fill('Ana María Pérez')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByRole('button', { name: 'Medio tiempo' }).click()
    await page.getByLabel('Salario básico mensual').fill('1000000')
    await page.getByLabel('Horas semanales').fill('20')
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(
      page.getByText(/Jornada parcial: 20 h\/semana/).filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText(/2\.523\.534/).filter({ visible: true }).first(),
    ).toBeVisible()
  })

  test('liquida por días con equivalencia mensual y auxilio proporcional', async ({ page }) => {
    await page.getByLabel('Nombre completo').fill('Ana María Pérez')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByRole('button', { name: 'Por días' }).click()
    await page.getByLabel('Valor del día').fill('100000')
    await page.getByLabel('Días por semana').fill('3')
    await page.getByLabel('Horas por día').fill('8')
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(
      page.getByText(/Pago por días:.*100\.000.*3 días\/semana/).filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText(/2\.998\.121/).filter({ visible: true }).first(),
    ).toBeVisible()
  })

  test('liquida por horas y salario pendiente en horas', async ({ page }) => {
    await page.getByLabel('Nombre completo').fill('Ana María Pérez')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByRole('button', { name: 'Por horas' }).click()
    await page.getByLabel('Valor de la hora').fill('12000')
    await page.getByLabel('Horas por semana').fill('20')
    await page.getByLabel('Días por semana').fill('5')
    await page.getByLabel('Horas pendientes de pago').fill('10')
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(
      page.getByText(/Pago por horas:.*12\.000.*20 h\/semana/).filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText('Salario pendiente por horas').filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(
      page.getByText(/2\.739\.492/).filter({ visible: true }).first(),
    ).toBeVisible()
  })

  test('mantiene las alertas en pantalla y no muestra el texto genérico de alcance', async ({
    page,
  }) => {
    await page.getByLabel('Nombre completo').fill('Ana María Pérez')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByRole('button', { name: 'Por horas' }).click()
    await page.getByLabel('Valor de la hora').fill('8000')
    await page.getByLabel('Horas por semana').fill('20')
    await page.getByLabel('Días por semana').fill('5')
    await calcular(page)

    await expect(page.getByText('Liquidación calculada')).toBeVisible()
    await expect(page.getByText('Advertencias del cálculo')).toBeVisible()
    await expect(
      page.getByText(/por debajo del mínimo proporcional/).filter({ visible: true }).first(),
    ).toBeVisible()
    await expect(page.getByText('Parámetros aplicados')).toBeVisible()
    await expect(page.getByText(/No cubre sector público/)).toHaveCount(0)
  })

  test('el PDF de un caso por días no incluye la leyenda de parámetros aplicados', async ({
    page,
  }) => {
    await page.getByLabel('Nombre completo').fill('Andrés Cárdenas')
    await page.getByLabel('Fecha de ingreso').fill('2026-01-01')
    await page.getByLabel('Fecha de retiro').fill('2026-12-31')
    await page.getByRole('button', { name: 'Por días' }).click()
    await page.getByLabel('Valor del día').fill('100000')
    await page.getByLabel('Días por semana').fill('3')
    await page.getByLabel('Horas por día').fill('8')
    await calcular(page)
    await expect(page.getByText('Liquidación calculada')).toBeVisible()

    const descarga = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Descargar PDF' }).click()
    const archivo = await descarga
    const ruta = await archivo.path()
    expect(ruta).not.toBeNull()
    const textoPdf = (await readFile(ruta as string)).toString('latin1')
    expect(textoPdf).toContain('Andrés Cárdenas')
    expect(textoPdf).not.toContain('Parámetros aplicados')
    expect(textoPdf).not.toContain('SMMLV')
    expect(textoPdf).not.toContain('Fuente:')
  })
})
