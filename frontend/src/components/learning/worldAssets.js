
const worldAssets = new Map(Object.entries({
  'contacto-seguro': {
    image: '/assets/worlds/contacto-seguro.png',
    color: '#63C98A',
    background: '#E5F7EB',
    description: 'Aprende a protegerte de desconocidos en internet.'
  },

  contrasenas: {
    image: '/assets/worlds/castillo-de-claves.png',
    color: '#E9B949',
    background: '#FFF3CE',
    description: 'Protege tus cuentas con contraseñas seguras.'
  },

  privacidad: {
    image: '/assets/worlds/bosque-de-huellas.png',
    color: '#7956C8',
    background: '#EEE7FF',
    description: 'Descubre cómo cuidar tu huella digital.'
  },

  phishing: {
    image: '/assets/worlds/cazador-de-anzuelos.png',
    color: '#56A8E8',
    background: '#E3F3FF',
    description: 'Detecta mensajes falsos y trampas digitales.'
  }
}));

export function getWorldAssets(moduleId) {
  return worldAssets.get(moduleId) ?? {
    image: null,
    color: '#7956C8',
    background: '#EEE7FF',
    description: 'Explora una nueva aventura digital.'
  };
}
