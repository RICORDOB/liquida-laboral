# Liquida Laboral

Calculadora de liquidaciones laborales definitivas en Colombia. 100% local: sin
backend, sin cuentas y sin que los datos salgan del navegador.

> **Resultado orientativo.** No es asesoría jurídica ni contable. Verifica los
> parámetros vigentes y los casos especiales antes de pagar.

## Qué calcula

- Cesantías e intereses sobre cesantías
- Prima de servicios
- Vacaciones causadas y no disfrutadas
- Indemnización por despido sin justa causa (Art. 64 CST)
- Salario y auxilio de transporte pendientes
- Sanción por mora (Art. 65 CST)
- Deducciones: salud, pensión, fondo de solidaridad, retención y otras
- Jornadas de tiempo completo, medio tiempo, pago por días y pago por horas

Cada concepto muestra su base, días, fórmula y la norma que lo respalda, para
que el cálculo sea auditable.

## Modos de uso

- **Individual**: formulario guiado con vista previa en vivo y resumen final.
- **Lote Excel**: procesa varios trabajadores desde una plantilla .xlsx; los
  errores de una fila no bloquean a las demás.
- **Historial**: guarda casos en `localStorage` y permite exportar/importar JSON.
- **Guía**: fórmulas, plazos legales, parámetros por año y preguntas frecuentes.

## Parámetros

Los SMMLV, auxilio de transporte y UVT están versionados por año (2015–2026) en
`src/engine/parametros.ts`. Verifica siempre la fuente oficial antes de pagar.

### Salario mínimo por año

Al marcar **«El trabajador devenga el salario mínimo»**, el motor segmenta el
periodo por año y aplica el SMMLV y el auxilio
vigentes en cada tramo. Así, un contrato que empezó en 2021 y terminó en 2026 se
liquida con el SMMLV de cada año, no con el de 2026. Las vacaciones, la
indemnización y el salario pendiente usan el SMMLV del año de retiro.

> **Nota 2026**: el Decreto 1469 de 2025 fue suspendido provisionalmente por el
> Consejo de Estado y reafirmado por decreto del 18 de febrero de 2026.

### Jornadas parciales y pago por días u horas

En «Salario y base de prestaciones» el selector **Jornada y forma de pago**
permite elegir:

- **Tiempo completo** (por defecto): comportamiento original con salario mensual.
- **Medio tiempo**: salario mensual real + horas semanales. El mínimo legal se
  compara contra `SMMLV × horas/semana ÷ jornada máxima`; cesantías, intereses,
  prima, vacaciones e indemnización usan el salario mensual real.
- **Por días**: valor del día, días por semana y horas por día. El salario mensual
  equivalente es `valor día × días/semana × 52/12`; el auxilio de transporte se
  liquida proporcional a los días trabajados por semana (referencia 5 días) y el
  salario pendiente se calcula a valor día.
- **Por horas**: valor de la hora, horas por semana y días por semana. El salario
  mensual equivalente es `valor hora × horas/semana × 52/12`; el auxilio se
  proporcionaliza por días trabajados y el salario pendiente se liquida con
  «Horas pendientes».

La jornada máxima semanal sigue la reducción gradual de la Ley 2101 de 2021:
48 h hasta jul-2023, 47 h desde jul-2023, 46 h desde jul-2024, 44 h desde
jul-2025 y 42 h desde el 15 de julio de 2026. La app no calcula aportes a
seguridad social: en jornada parcial o pago por días/horas esos aportes tienen
reglas propias (base mínima de 1 SMMLV si se trabaja todo el mes o cotización
por semanas si se laboran días sueltos).

Las entradas antiguas sin modalidad se leen como **tiempo completo**. En el lote
las columnas `modalidad_jornada`, `horas_semanales`, `dias_semana`,
`horas_por_dia`, `valor_dia`, `valor_hora` y `horas_pendientes` son opcionales;
una fila sin ellas se procesa como tiempo completo.

## Stack

- **Vite + React 19 + TypeScript** (UI)
- **Tailwind CSS v4** (estilos)
- **Vitest + fast-check** (motor de cálculo y pruebas de propiedades)
- **read-excel-file + write-excel-file** (Excel .xlsx)
- **jsPDF + jspdf-autotable** (PDF)

El motor de cálculo es TypeScript puro en `src/engine/`, independiente del
framework: recibe una entrada, devuelve un resultado auditable.

## Arquitectura

```
src/
├── engine/        # Motor de cálculo (sin React)
│   ├── calculo.ts     # Núcleo de liquidación
│   ├── fechas.ts      # Utilidades de fechas
│   ├── parametros.ts  # SMMLV, auxilio, UVT por año
│   ├── formato.ts     # Formato COP / números
│   ├── jornada.ts     # Modalidades de jornada y mínimos proporcionales
│   ├── formulario.ts  # Conversión formulario <-> entrada
│   ├── validacion.ts  # Validación de entradas
│   ├── xlsx.ts        # Procesamiento por lote (Excel)
│   └── pdf.ts         # Generación de PDF
├── lib/           # Persistencia y utilidades del navegador
│   ├── storage.ts     # localStorage (casos y borrador)
│   ├── descargas.ts   # Descargas en el navegador
│   └── markdown.tsx   # Renderizado de documentos legales
├── components/    # UI base (Icon, Card, Button, Field...)
├── features/
│   ├── liquidacion/   # Formulario + resultado
│   ├── lote/          # Procesamiento Excel (.xlsx)
│   ├── historial/     # Casos guardados
│   ├── guia/          # Fórmulas y referencia
│   └── legal/         # Aviso, privacidad y términos
└── App.tsx        # Enrutado de vistas, header y footer
```

## Supuestos de la versión 1

- Los días se cuentan con convención 30/360: mes completo = 30 días y año =
  360; los meses parciales se cuentan por diferencia de días dentro del mes
  (p. ej. del 15 al 30 = 15 días).
- Cesantías y prima se calculan sobre el salario reportado. Si hubo cambios,
  reporta el promedio del último año, o marca «salario mínimo» para que se use el
  SMMLV de cada año.
- Las cesantías ya consignadas y la prima ya pagada se excluyen con fechas
  opcionales.
- La prima se liquida por defecto desde el inicio del semestre del retiro
  (máx. 180 días). El formulario permite elegir **anual** (1-ene a retiro, hasta
  360 días, por acuerdo entre las partes), **todo el vínculo** (desde el ingreso)
  o **desde último pago** (fecha manual); en lote, la columna `modo_prima`. Si
  hay periodos anteriores al semestre actual, el resultado lo advierte.
- El auxilio de transporte se puede activar o desactivar. Si se desactiva
  (acuerdo entre las partes), cesantías y prima se liquidan sin auxilio, incluso
  en salario mínimo, y se muestra una advertencia en el resultado.
- Si no indicas la fecha de cesantías consignadas, los intereses se calculan
  sobre todo el vínculo. Como en la práctica las cesantías de años anteriores ya
  fueron consignadas, indica esa fecha para liquidar solo el periodo pendiente.
- La retención en la fuente se ingresa manualmente; no se calcula sola.
- No cubre sector público, cesantías retroactivas, convenciones colectivas,
  salario en especie ni regímenes especiales.
- Parámetros cargados de 2015 a 2026; periodos anteriores a 2015 usan el SMMLV
  de 2015 (con advertencia).

## Desarrollo

```bash
npm install        # instalar dependencias
npm run dev        # servidor de desarrollo
npm run build      # typecheck + build de producción
npm test           # pruebas del motor (vitest)
```

## Cumplimiento legal

El proyecto incluye borradores en `docs/legal/` (también servidos en
`/legal/*.md`): política de privacidad, términos, disclaimer y checklist de
cumplimiento. Son **borradores operativos** con placeholders (`[RAZÓN SOCIAL]`,
`[NIT]`, `[CORREO]`) que debes completar y hacer revisar por un abogado antes de
usar la app con datos reales.

## Privacidad

Nada sale del navegador: no hay analítica, cookies ni llamadas a terceros. Los
datos se guardan en `localStorage` y se exportan a PDF/Excel/JSON solo cuando tú lo
decides. En equipos compartidos, usa un perfil exclusivo y borra la información
al terminar.
