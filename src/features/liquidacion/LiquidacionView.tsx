import { useMemo, useState } from 'react'
import { Icon } from '../../components/Icon'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  MoneyInput,
  SectionTitle,
  Select,
  TextInput,
} from '../../components/ui'
import { calcularLiquidacion } from '../../engine/calculo'
import { aEntrada, FORMULARIO_INICIAL, modoPrimaEfectivo } from '../../engine/formulario'
import { formatCOP, formatNumero } from '../../engine/formato'
import {
  ETIQUETAS_MODALIDAD,
  jornadaMaximaAnio,
  minimoProporcional,
  salarioMensualEquivalente,
} from '../../engine/jornada'
import { ANIOS_DISPONIBLES, anioVigente, getParametros } from '../../engine/parametros'
import type {
  FormularioLiquidacion,
  ModalidadJornada,
  ModoPrima,
  MotivoTerminacion,
  ResultadoLiquidacion,
  TipoContrato,
  TipoSalario,
} from '../../engine/types'
import { validarEntrada } from '../../engine/validacion'
import { ResultadoView } from './ResultadoView'

interface Props {
  formulario: FormularioLiquidacion
  setFormulario: (formulario: FormularioLiquidacion) => void
  onGuardarCaso: (resultado: ResultadoLiquidacion) => void
  onIrAHistorial: () => void
}

const ETIQUETAS_SALARIO: Record<TipoSalario, string> = {
  fijo: 'Fijo',
  variable: 'Variable',
  integral: 'Integral',
}

const MODALIDADES: readonly ModalidadJornada[] = [
  'completa',
  'parcial',
  'por_dias',
  'por_horas',
]

const AYUDA_MODALIDAD: Record<ModalidadJornada, string> = {
  completa: 'Jornada completa con salario mensual (comportamiento habitual).',
  parcial:
    'Medio tiempo u otra jornada reducida con salario mensual. El mínimo legal y las prestaciones se calculan de forma proporcional a las horas.',
  por_dias:
    'Pago por día trabajado. El salario mensual equivalente se obtiene con valor día × días/semana × 52/12.',
  por_horas:
    'Pago por hora trabajada. El salario mensual equivalente se obtiene con valor hora × horas/semana × 52/12.',
}

const ETIQUETAS_CONTRATO: Record<TipoContrato, string> = {
  indefinido: 'Término indefinido',
  fijo: 'Término fijo',
  obra: 'Obra o labor',
}

const ETIQUETAS_MOTIVO: Record<MotivoTerminacion, string> = {
  renuncia: 'Renuncia voluntaria',
  despido_sin_justa: 'Despido sin justa causa',
  despido_con_justa: 'Despido con justa causa',
  mutuo_acuerdo: 'Mutuo acuerdo',
  fin_plazo: 'Fin del plazo pactado',
  fin_obra: 'Fin de la obra o labor',
}

const ETIQUETAS_MODO_PRIMA: Record<ModoPrima, string> = {
  semestral: 'Semestral (por defecto)',
  anual: 'Anual (acuerdo entre las partes)',
  todo: 'Todo el vínculo laboral',
  ultimo_pago: 'Desde último pago (fecha)',
}

export function LiquidacionView({
  formulario,
  setFormulario,
  onGuardarCaso,
  onIrAHistorial,
}: Props) {
  const [paso, setPaso] = useState<'formulario' | 'resultado'>('formulario')
  const [resultadoFinal, setResultadoFinal] = useState<ResultadoLiquidacion | null>(null)
  const [mostrarErrores, setMostrarErrores] = useState(false)
  const [guardado, setGuardado] = useState(false)

  const entrada = useMemo(() => aEntrada(formulario), [formulario])
  const validacion = useMemo(() => validarEntrada(entrada), [entrada])
  const erroresPorCampo = useMemo(
    () => new Map(validacion.errores.map((error) => [error.campo, error.mensaje])),
    [validacion.errores],
  )

  const preview = useMemo(() => {
    if (!validacion.ok) return null
    try {
      return calcularLiquidacion(entrada)
    } catch {
      return null
    }
  }, [entrada, validacion.ok])

  const parametros = getParametros(Number(formulario.anioParametros) || anioVigente())
  const modoPrimaActual = modoPrimaEfectivo(formulario.modoPrima, formulario.ultimoPagoPrima)
  const error = (campo: string) => (mostrarErrores ? erroresPorCampo.get(campo) : undefined)
  const modalidad = formulario.modalidadJornada ?? 'completa'
  const esTarifa = modalidad === 'por_dias' || modalidad === 'por_horas'
  const esMinimo = formulario.salarioEsMinimo
  const jornadaMaxima = jornadaMaximaAnio(parametros.anio)
  const salarioEquivalente =
    modalidad === 'completa' ? 0 : salarioMensualEquivalente(entrada.contrato, parametros)
  const minimosJornada =
    modalidad === 'completa' ? null : minimoProporcional(entrada.contrato, parametros, parametros.anio)

  function cambiarModalidad(valor: ModalidadJornada) {
    const tarifa = valor === 'por_dias' || valor === 'por_horas'
    setFormulario({
      ...formulario,
      modalidadJornada: valor,
      // El salario integral y el variable no aplican a pago por tarifa; el
      // integral tampoco a jornada parcial. Se evita dejar un dato oculto.
      tipoSalario:
        tarifa || (valor === 'parcial' && formulario.tipoSalario === 'integral')
          ? 'fijo'
          : formulario.tipoSalario,
      // En pago por horas el pendiente se mide en horas, no en días.
      ...(valor === 'por_horas' ? { diasSalarioPendiente: '0' } : {}),
    })
  }

  function actualizar<K extends keyof FormularioLiquidacion>(
    campo: K,
    valor: FormularioLiquidacion[K],
  ) {
    setFormulario({ ...formulario, [campo]: valor })
  }

  function cambiarModoPrima(valor: ModoPrima) {
    setFormulario({
      ...formulario,
      modoPrima: valor,
      // La fecha solo aplica en modo «desde último pago»: se limpia al cambiar
      // para no dejar un dato oculto que el motor deba ignorar.
      ultimoPagoPrima: valor === 'ultimo_pago' ? formulario.ultimoPagoPrima : '',
    })
  }

  function calcular() {
    setMostrarErrores(true)
    if (!validacion.ok || !preview) {
      const primero = validacion.errores[0]
      if (primero) {
        document.getElementById(primero.campo)?.focus()
      }
      return
    }
    setResultadoFinal(preview)
    setPaso('resultado')
    setGuardado(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function nueva() {
    setFormulario(FORMULARIO_INICIAL)
    setResultadoFinal(null)
    setPaso('formulario')
    setMostrarErrores(false)
    setGuardado(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function guardar() {
    if (!resultadoFinal) return
    onGuardarCaso(resultadoFinal)
    setGuardado(true)
    window.setTimeout(() => setGuardado(false), 2500)
  }

  const campoAnio = (
    <Field
      label="Año de parámetros"
      htmlFor="anioParametros"
      hint="Define SMMLV, auxilio y UVT aplicables."
    >
      <Select
        id="anioParametros"
        value={formulario.anioParametros}
        onChange={(event) => actualizar('anioParametros', event.target.value)}
      >
        {ANIOS_DISPONIBLES.map((anio) => (
          <option key={anio} value={anio}>
            {anio}
          </option>
        ))}
      </Select>
    </Field>
  )

  if (paso === 'resultado' && resultadoFinal) {
    return (
      <ResultadoView
        resultado={resultadoFinal}
        guardado={guardado}
        onEditar={() => {
          setPaso('formulario')
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
        onNueva={nueva}
        onGuardar={guardar}
        onIrAHistorial={onIrAHistorial}
      />
    )
  }

  return (
    <div>
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variante="teal">
            <Icon name="sparkles" size={12} />
            Parámetros {parametros.anio}
          </Badge>
          <Badge variante="slate">
            <Icon name="lock" size={11} />
            Cálculo 100% local
          </Badge>
        </div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 sm:text-[32px]">
          Liquidación laboral
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Cesantías, intereses, prima, vacaciones, indemnización y salarios pendientes,
          con la fórmula y la norma de cada concepto.
        </p>
      </div>

      <div className="mb-6 grid gap-2 text-[11.5px] text-slate-600 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
          <span>SMMLV {parametros.anio}</span>
          <strong className="font-semibold text-slate-900">{formatCOP(parametros.smmlv)}</strong>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
          <span>Auxilio de transporte</span>
          <strong className="font-semibold text-slate-900">
            {formatCOP(parametros.auxilioTransporte)}
          </strong>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2">
          <span>UVT</span>
          <strong className="font-semibold text-slate-900">{formatCOP(parametros.uvt)}</strong>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <Card>
            <SectionTitle
              icono="users"
              titulo="Trabajador y contrato"
              paso="Paso 1"
              descripcion="Datos mínimos para identificar la relación laboral."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Nombre completo" htmlFor="nombre" error={error('nombre')}>
                <TextInput
                  id="nombre"
                  value={formulario.nombre}
                  onChange={(event) => actualizar('nombre', event.target.value)}
                  placeholder="Ana María Pérez"
                  autoComplete="off"
                />
              </Field>

              <Field
                label="Documento"
                htmlFor="documento"
                hint="Opcional. Se usa solo para identificar el caso."
              >
                <TextInput
                  id="documento"
                  value={formulario.documento}
                  onChange={(event) => actualizar('documento', event.target.value)}
                  placeholder="C.C. 1.234.567.890"
                  autoComplete="off"
                />
              </Field>

              <Field label="Tipo de contrato" htmlFor="tipoContrato">
                <Select
                  id="tipoContrato"
                  value={formulario.tipoContrato}
                  onChange={(event) =>
                    actualizar('tipoContrato', event.target.value as TipoContrato)
                  }
                >
                  {Object.entries(ETIQUETAS_CONTRATO).map(([valor, etiqueta]) => (
                    <option key={valor} value={valor}>
                      {etiqueta}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="Fecha de ingreso"
                htmlFor="fechaIngreso"
                error={error('fechaIngreso')}
              >
                <TextInput
                  id="fechaIngreso"
                  type="date"
                  value={formulario.fechaIngreso}
                  onChange={(event) => actualizar('fechaIngreso', event.target.value)}
                />
              </Field>

              <Field
                label="Fecha de retiro"
                htmlFor="fechaRetiro"
                error={error('fechaRetiro')}
              >
                <TextInput
                  id="fechaRetiro"
                  type="date"
                  value={formulario.fechaRetiro}
                  onChange={(event) => actualizar('fechaRetiro', event.target.value)}
                />
              </Field>

              {formulario.tipoContrato === 'fijo' ? (
                <Field
                  label="Fecha de fin del contrato"
                  htmlFor="fechaFinContrato"
                  error={error('fechaFinContrato')}
                  hint="Necesaria para calcular la indemnización si se termina antes."
                >
                  <TextInput
                    id="fechaFinContrato"
                    type="date"
                    value={formulario.fechaFinContrato}
                    onChange={(event) =>
                      actualizar('fechaFinContrato', event.target.value)
                    }
                  />
                </Field>
              ) : null}
            </div>
          </Card>

          <Card>
            <SectionTitle
              icono="calculator"
              titulo="Salario y base de prestaciones"
              paso="Paso 2"
              descripcion="El auxilio de transporte entra en cesantías y prima, no en vacaciones."
            />
            <div className="space-y-4 p-5">
              <Checkbox
                id="salarioEsMinimo"
                checked={formulario.salarioEsMinimo}
                onChange={(valor) => actualizar('salarioEsMinimo', valor)}
                label="El trabajador devenga el salario mínimo"
                hint={
                  esMinimo
                    ? modalidad === 'completa'
                      ? 'Se usa el SMMLV y el auxilio vigentes en cada año del contrato, para liquidar periodos anteriores con el valor correcto.'
                      : 'Se usa el SMMLV proporcional a la jornada (o el mínimo por día/hora) y el auxilio vigentes en cada año del contrato.'
                    : 'Márcalo si el trabajador gana el salario mínimo; se calculará automáticamente según la jornada.'
                }
              />

              {esMinimo ? (
                <Alert variante="info" titulo="Salario mínimo por año">
                  {modalidad === 'completa'
                    ? 'No necesitas ingresar el salario: cada año se toma el SMMLV y el auxilio de transporte de ese año. Puedes desactivar el auxilio abajo si hay un acuerdo entre las partes.'
                    : 'No necesitas ingresar el salario ni la tarifa: cada año se toma el SMMLV proporcional a la jornada (o el mínimo por día/hora) y el auxilio de transporte de ese año.'}
                </Alert>
              ) : null}

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-slate-700">
                  Jornada y forma de pago
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-4">
                  {MODALIDADES.map((opcion) => (
                    <button
                      key={opcion}
                      type="button"
                      aria-pressed={modalidad === opcion}
                      onClick={() => cambiarModalidad(opcion)}
                      className={`rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition ${
                        modalidad === opcion
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {ETIQUETAS_MODALIDAD[opcion]}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                  {AYUDA_MODALIDAD[modalidad]}
                </p>
              </div>

              {modalidad === 'completa' || modalidad === 'parcial' ? (
                <div>
                  <span className="mb-1.5 block text-[13px] font-medium text-slate-700">
                    Tipo de salario
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                    {(['fijo', 'variable', 'integral'] as const).map((tipo) => {
                      const bloqueado =
                        esMinimo || (tipo === 'integral' && modalidad !== 'completa')
                      return (
                        <button
                          key={tipo}
                          type="button"
                          disabled={bloqueado}
                          onClick={() => actualizar('tipoSalario', tipo)}
                          className={`rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition ${
                            bloqueado
                              ? 'cursor-not-allowed opacity-40'
                              : formulario.tipoSalario === tipo
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {ETIQUETAS_SALARIO[tipo]}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                {modalidad === 'completa' || modalidad === 'parcial' ? (
                  <Field
                    label="Salario básico mensual"
                    htmlFor="salarioBasico"
                    error={error('salarioBasico')}
                    hint={
                      esMinimo
                        ? modalidad === 'parcial'
                          ? 'Automático: se usa el SMMLV proporcional a la jornada.'
                          : 'Automático: se usa el SMMLV de cada año.'
                        : modalidad === 'parcial'
                          ? 'Salario mensual real pactado para la jornada parcial, sin auxilio ni variables.'
                          : 'Sin auxilio de transporte ni pagos variables.'
                    }
                  >
                    <MoneyInput
                      id="salarioBasico"
                      value={formulario.salarioBasico}
                      onChange={(event) => actualizar('salarioBasico', event.target.value)}
                      placeholder={
                        esMinimo
                          ? modalidad === 'parcial'
                            ? 'Automático (SMMLV proporcional)'
                            : 'Automático (SMMLV por año)'
                          : '1.750.905'
                      }
                      disabled={esMinimo}
                    />
                  </Field>
                ) : null}

                {modalidad === 'parcial' ? (
                  <Field
                    label="Horas semanales"
                    htmlFor="horasSemanales"
                    error={error('horasSemanales')}
                    hint={`La jornada máxima legal es de ${formatNumero(jornadaMaxima)} horas semanales.`}
                  >
                    <TextInput
                      id="horasSemanales"
                      type="number"
                      min="1"
                      step="0.5"
                      value={formulario.horasSemanales}
                      onChange={(event) =>
                        actualizar('horasSemanales', event.target.value)
                      }
                    />
                  </Field>
                ) : null}

                {modalidad === 'por_dias' ? (
                  <>
                    <Field
                      label="Valor del día"
                      htmlFor="valorDia"
                      error={error('valorDia')}
                      hint={
                        esMinimo
                          ? 'Automático: se usa el mínimo proporcional por día.'
                          : 'Valor pactado por cada día trabajado.'
                      }
                    >
                      <MoneyInput
                        id="valorDia"
                        value={formulario.valorDia}
                        onChange={(event) => actualizar('valorDia', event.target.value)}
                        placeholder={
                          esMinimo && minimosJornada
                            ? formatCOP(minimosJornada.dia)
                            : '0'
                        }
                        disabled={esMinimo}
                      />
                    </Field>
                    <Field
                      label="Días por semana"
                      htmlFor="diasSemana"
                      error={error('diasSemana')}
                      hint="Días trabajados en una semana (1 a 7)."
                    >
                      <TextInput
                        id="diasSemana"
                        type="number"
                        min="1"
                        max="7"
                        step="1"
                        value={formulario.diasSemana}
                        onChange={(event) => actualizar('diasSemana', event.target.value)}
                      />
                    </Field>
                    <Field
                      label="Horas por día"
                      htmlFor="horasPorDia"
                      error={error('horasPorDia')}
                      hint="Se usan para el mínimo legal proporcional y la jornada."
                    >
                      <TextInput
                        id="horasPorDia"
                        type="number"
                        min="1"
                        max="24"
                        step="0.5"
                        value={formulario.horasPorDia}
                        onChange={(event) => actualizar('horasPorDia', event.target.value)}
                      />
                    </Field>
                  </>
                ) : null}

                {modalidad === 'por_horas' ? (
                  <>
                    <Field
                      label="Valor de la hora"
                      htmlFor="valorHora"
                      error={error('valorHora')}
                      hint={
                        esMinimo
                          ? 'Automático: se usa el mínimo proporcional por hora.'
                          : 'Valor pactado por cada hora trabajada.'
                      }
                    >
                      <MoneyInput
                        id="valorHora"
                        value={formulario.valorHora}
                        onChange={(event) => actualizar('valorHora', event.target.value)}
                        placeholder={
                          esMinimo && minimosJornada
                            ? formatCOP(minimosJornada.hora)
                            : '0'
                        }
                        disabled={esMinimo}
                      />
                    </Field>
                    <Field
                      label="Horas por semana"
                      htmlFor="horasSemanales"
                      error={error('horasSemanales')}
                      hint={`La jornada máxima legal es de ${formatNumero(jornadaMaxima)} horas semanales.`}
                    >
                      <TextInput
                        id="horasSemanales"
                        type="number"
                        min="1"
                        step="0.5"
                        value={formulario.horasSemanales}
                        onChange={(event) =>
                          actualizar('horasSemanales', event.target.value)
                        }
                      />
                    </Field>
                    <Field
                      label="Días por semana"
                      htmlFor="diasSemana"
                      error={error('diasSemana')}
                      hint="Días trabajados en una semana (1 a 7); define el auxilio proporcional."
                    >
                      <TextInput
                        id="diasSemana"
                        type="number"
                        min="1"
                        max="7"
                        step="1"
                        value={formulario.diasSemana}
                        onChange={(event) => actualizar('diasSemana', event.target.value)}
                      />
                    </Field>
                  </>
                ) : null}

                {modalidad === 'completa' || modalidad === 'parcial' ? (
                  formulario.tipoSalario === 'variable' ? (
                    <Field
                      label="Promedio mensual de variables"
                      htmlFor="promedioVariable"
                      error={error('promedioVariable')}
                      hint="Comisiones, bonos u horas extras de los últimos 12 meses."
                    >
                      <MoneyInput
                        id="promedioVariable"
                        value={formulario.promedioVariable}
                        onChange={(event) =>
                          actualizar('promedioVariable', event.target.value)
                        }
                        placeholder="0"
                      />
                    </Field>
                  ) : (
                    campoAnio
                  )
                ) : (
                  campoAnio
                )}
              </div>

              {!esTarifa && formulario.tipoSalario === 'variable' ? campoAnio : null}

              {modalidad !== 'completa' && minimosJornada ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-600">
                  <p>
                    Salario mensual equivalente para prestaciones:{' '}
                    <strong className="font-semibold text-slate-900">
                      {formatCOP(salarioEquivalente)}
                    </strong>
                    {modalidad === 'por_dias'
                      ? ' (valor día × días/semana × 52/12)'
                      : modalidad === 'por_horas'
                        ? ' (valor hora × horas/semana × 52/12)'
                        : null}
                  </p>
                  <p className="mt-1">
                    Mínimo proporcional ({formatNumero(jornadaMaxima)} h/semana en{' '}
                    {parametros.anio}):{' '}
                    <strong className="font-semibold text-slate-900">
                      {modalidad === 'por_horas'
                        ? `${formatCOP(minimosJornada.hora)} por hora`
                        : modalidad === 'por_dias'
                          ? `${formatCOP(minimosJornada.dia)} por día`
                          : `${formatCOP(minimosJornada.mes)} al mes`}
                    </strong>
                    {esTarifa ? ` · ${formatCOP(minimosJornada.mes)} al mes` : null}
                  </p>
                </div>
              ) : null}

              <Checkbox
                id="auxilioTransporte"
                checked={formulario.recibeAuxilioTransporte}
                onChange={(valor) => actualizar('recibeAuxilioTransporte', valor)}
                label="Recibe auxilio de transporte"
                hint={
                  esTarifa
                    ? `Aplica hasta 2 SMMLV (${formatCOP(parametros.smmlv * 2)}) y se liquida proporcional a los días trabajados por semana (referencia 5 días hábiles). Se suma a la base de cesantías y prima.`
                    : esMinimo
                      ? 'Con salario mínimo normalmente aplica. Desmárcalo si hay un acuerdo entre las partes para no pagarlo: se liquidará sin auxilio.'
                      : `Aplica hasta 2 SMMLV (${formatCOP(parametros.smmlv * 2)}). Se suma a la base de cesantías y prima. Desmárcalo si hay un acuerdo entre las partes.`
                }
              />

              {formulario.tipoSalario === 'integral' &&
              !esMinimo &&
              modalidad === 'completa' ? (
                <Alert variante="info" titulo="Salario integral">
                  Las cesantías, intereses y prima ya están incluidos en el factor
                  prestacional. Solo se liquidan vacaciones, salario pendiente e
                  indemnización.
                </Alert>
              ) : null}
            </div>
          </Card>

          <Card>
            <SectionTitle
              icono="scale"
              titulo="Terminación y ajustes"
              paso="Paso 3"
              descripcion="El motivo define si hay indemnización. Los ajustes evitan pagar dos veces."
            />
            <div className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Motivo de terminación" htmlFor="motivo">
                  <Select
                    id="motivo"
                    value={formulario.motivo}
                    onChange={(event) =>
                      actualizar('motivo', event.target.value as MotivoTerminacion)
                    }
                  >
                    {Object.entries(ETIQUETAS_MOTIVO).map(([valor, etiqueta]) => (
                      <option key={valor} value={valor}>
                        {etiqueta}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Días de vacaciones disfrutados"
                  htmlFor="diasVacacionesDisfrutados"
                  error={error('diasVacacionesDisfrutados')}
                  hint="Días ya tomados y pagados durante la relación."
                >
                  <TextInput
                    id="diasVacacionesDisfrutados"
                    type="number"
                    min="0"
                    step="0.5"
                    value={formulario.diasVacacionesDisfrutados}
                    onChange={(event) =>
                      actualizar('diasVacacionesDisfrutados', event.target.value)
                    }
                  />
                </Field>

                {modalidad === 'por_horas' ? (
                  <Field
                    label="Horas pendientes de pago"
                    htmlFor="horasPendientes"
                    error={error('horasPendientes')}
                    hint="Horas del último periodo que aún no se han pagado. Se liquidan a valor hora."
                  >
                    <TextInput
                      id="horasPendientes"
                      type="number"
                      min="0"
                      step="0.5"
                      value={formulario.horasPendientes}
                      onChange={(event) =>
                        actualizar('horasPendientes', event.target.value)
                      }
                    />
                  </Field>
                ) : (
                  <Field
                    label="Días de salario pendiente"
                    htmlFor="diasSalarioPendiente"
                    error={error('diasSalarioPendiente')}
                    hint={
                      modalidad === 'por_dias'
                        ? 'Días trabajados del último periodo que aún no se han pagado. Se liquidan a valor día.'
                        : 'Días del último periodo que aún no se han pagado.'
                    }
                  >
                    <TextInput
                      id="diasSalarioPendiente"
                      type="number"
                      min="0"
                      step="0.5"
                      value={formulario.diasSalarioPendiente}
                      onChange={(event) =>
                        actualizar('diasSalarioPendiente', event.target.value)
                      }
                    />
                  </Field>
                )}

              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                  Ajustes de prestaciones y deducciones
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Cesantías consignadas hasta"
                    htmlFor="cesantiasConsignadasHasta"
                    error={error('cesantiasConsignadasHasta')}
                    hint="Si ya consignaste al fondo, solo se liquidan cesantías e intereses del periodo posterior."
                  >
                    <TextInput
                      id="cesantiasConsignadasHasta"
                      type="date"
                      value={formulario.cesantiasConsignadasHasta}
                      onChange={(event) =>
                        actualizar('cesantiasConsignadasHasta', event.target.value)
                      }
                    />
                  </Field>

                  <Field
                    label="Periodo de prima a liquidar"
                    htmlFor="modoPrima"
                    hint="Semestral: desde el inicio del semestre del retiro (máx. 180 días). Anual: desde el 1 de enero (hasta 360 días) por acuerdo. Todo el vínculo: todos los días trabajados."
                  >
                    <Select
                      id="modoPrima"
                      value={modoPrimaActual}
                      onChange={(event) =>
                        cambiarModoPrima(event.target.value as ModoPrima)
                      }
                    >
                      {Object.entries(ETIQUETAS_MODO_PRIMA).map(([valor, etiqueta]) => (
                        <option key={valor} value={valor}>
                          {etiqueta}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  {modoPrimaActual === 'ultimo_pago' ? (
                    <Field
                      label="Última prima pagada hasta"
                      htmlFor="ultimoPagoPrima"
                      error={error('ultimoPagoPrima')}
                      hint="Se liquida desde el día siguiente a esta fecha hasta el retiro."
                    >
                      <TextInput
                        id="ultimoPagoPrima"
                        type="date"
                        value={formulario.ultimoPagoPrima}
                        onChange={(event) =>
                          actualizar('ultimoPagoPrima', event.target.value)
                        }
                      />
                    </Field>
                  ) : null}

                  <Field
                    label="Otras deducciones"
                    htmlFor="otrasDeducciones"
                    error={error('otrasDeducciones')}
                    hint="Préstamos, libranzas o embargos autorizados."
                  >
                    <MoneyInput
                      id="otrasDeducciones"
                      value={formulario.otrasDeducciones}
                      onChange={(event) =>
                        actualizar('otrasDeducciones', event.target.value)
                      }
                      placeholder="0"
                    />
                  </Field>

                  <Field
                    label="Retención en la fuente"
                    htmlFor="retencionFuente"
                    error={error('retencionFuente')}
                    hint="Valor manual. No se calcula automáticamente."
                  >
                    <MoneyInput
                      id="retencionFuente"
                      value={formulario.retencionFuente}
                      onChange={(event) =>
                        actualizar('retencionFuente', event.target.value)
                      }
                      placeholder="0"
                    />
                  </Field>
                </div>

                <div className="mt-4 space-y-3">
                  {modoPrimaActual === 'semestral' ? (
                    <Checkbox
                      id="primaJunioPagada"
                      checked={formulario.primaJunioPagada}
                      onChange={(valor) => actualizar('primaJunioPagada', valor)}
                      label="Prima de junio ya pagada"
                      hint="Marca si ya pagaste la prima del primer semestre (enero–junio). El cálculo arranca desde el 1 de julio."
                    />
                  ) : null}

                  <Checkbox
                    id="incluirSancionMora"
                    checked={formulario.incluirSancionMora}
                    onChange={(valor) => actualizar('incluirSancionMora', valor)}
                    label="Incluir sanción por mora en el pago"
                    hint="Un día de salario por día de retraso, máximo 24 meses (Art. 65 CST)."
                  />

                  {formulario.incluirSancionMora ? (
                    <Field
                      label="Fecha de pago de la liquidación"
                      htmlFor="fechaPagoLiquidacion"
                      error={error('fechaPagoLiquidacion')}
                    >
                      <TextInput
                        id="fechaPagoLiquidacion"
                        type="date"
                        value={formulario.fechaPagoLiquidacion}
                        onChange={(event) =>
                          actualizar('fechaPagoLiquidacion', event.target.value)
                        }
                      />
                    </Field>
                  ) : null}
                </div>
              </div>
            </div>
          </Card>
        </div>

        <aside className="h-fit space-y-4 lg:sticky lg:top-24">
          <Card className="overflow-hidden">
            <div className="bg-slate-900 px-5 py-4 text-white">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-slate-400">
                Neto estimado
              </p>
              <p className="mt-1 text-[30px] font-semibold tracking-tight">
                {preview ? formatCOP(preview.netoPagar) : '—'}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-400">
                {preview
                  ? `${preview.diasTotales} días liquidados · ${preview.conceptos.length} conceptos${
                      modalidad !== 'completa' ? ` · ${ETIQUETAS_MODALIDAD[modalidad]}` : ''
                    }`
                  : 'Completa los datos para ver el cálculo'}
              </p>
            </div>

            <div className="space-y-2.5 p-5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-slate-500">Total devengado</span>
                <span className="font-medium text-slate-900">
                  {preview ? formatCOP(preview.totalDevengado) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-slate-500">Deducciones</span>
                <span className="font-medium text-slate-900">
                  {preview ? formatCOP(preview.totalDeducciones) : '—'}
                </span>
              </div>
              {preview && modalidad !== 'completa' ? (
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-slate-500">Salario mensual equivalente</span>
                  <span className="font-medium text-slate-900">
                    {formatCOP(preview.salarioOrdinario)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-slate-500">Base de prestaciones</span>
                <span className="font-medium text-slate-900">
                  {preview ? formatCOP(preview.basePrestaciones) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-slate-500">Auxilio de transporte</span>
                <span className="font-medium text-slate-900">
                  {preview ? formatCOP(preview.auxilio) : '—'}
                </span>
              </div>

              {preview && preview.conceptos.length > 0 ? (
                <div className="space-y-1.5 border-t border-slate-100 pt-3">
                  {preview.conceptos.slice(0, 5).map((concepto) => (
                    <div
                      key={concepto.id}
                      className="flex items-start justify-between gap-3 text-[11.5px]"
                    >
                      <span className="text-slate-500">{concepto.nombre}</span>
                      <span className="shrink-0 font-medium text-slate-700">
                        {formatCOP(concepto.valor)}
                      </span>
                    </div>
                  ))}
                  {preview.conceptos.length > 5 ? (
                    <p className="text-[11px] text-slate-400">
                      y {preview.conceptos.length - 5} conceptos más...
                    </p>
                  ) : null}
                </div>
              ) : null}

              {preview && preview.advertencias.length > 0 ? (
                <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
                  <Icon name="alert" size={12} className="mt-0.5 shrink-0" />
                  <span>
                    {preview.advertencias.length} advertencia
                    {preview.advertencias.length === 1 ? '' : 's'} para revisar.
                  </span>
                </div>
              ) : null}
            </div>

            <div className="border-t border-slate-100 p-5">
              <Button onClick={calcular} tamano="lg" className="w-full">
                Calcular liquidación
                <Icon name="arrowRight" size={16} />
              </Button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <Icon name="lock" size={12} />
                Tus datos no salen de este navegador.
              </p>
            </div>
          </Card>

          {mostrarErrores && !validacion.ok ? (
            <Alert variante="danger" titulo="Revisa estos datos">
              <ul className="list-disc space-y-0.5 pl-4">
                {validacion.errores.map((item) => (
                  <li key={item.campo}>{item.mensaje}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-[11.5px] leading-relaxed text-slate-500">
            <p className="mb-1 flex items-center gap-1.5 font-medium text-slate-700">
              <Icon name="info" size={13} />
              Antes de pagar
            </p>
            Verifica el motivo de terminación, los días de vacaciones y si las
            cesantías ya fueron consignadas antes de finalizar el pago.
          </div>
        </aside>
      </div>
    </div>
  )
}
