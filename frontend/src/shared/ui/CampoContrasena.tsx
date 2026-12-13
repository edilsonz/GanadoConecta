import { useState, type ComponentProps } from 'react'
import { Icono } from './Icono'

type Props = Omit<ComponentProps<'input'>, 'type' | 'id'> & { id: string; etiqueta: string }

export function CampoContrasena({ id, etiqueta, ...props }: Props) {
  const [visible, setVisible] = useState(false)

  return <>
    <label htmlFor={id}>{etiqueta}</label>
    <div className="password-control cuenta-input-icono">
      <Icono nombre="candado"/>
      <input {...props} id={id} type={visible ? 'text' : 'password'} />
      <button type="button" aria-controls={id} aria-label={visible ? 'Ocultar: ' + etiqueta : 'Mostrar: ' + etiqueta}
        disabled={props.disabled} onClick={() => setVisible(actual => !actual)}>
        <Icono nombre={visible ? 'oculto' : 'visible'}/>
      </button>
    </div>
  </>
}
