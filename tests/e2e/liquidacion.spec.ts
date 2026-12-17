import { test, expect } from '@playwright/test'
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
})
