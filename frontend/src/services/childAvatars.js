export const AVATARS = [
  { id: 'zorro', label: 'Zorro', image: '/assets/avatars/zorro.png', tone: 'lilac' },
  { id: 'gato', label: 'Gato', image: '/assets/avatars/gato.png', tone: 'pink' },
  { id: 'perro', label: 'Perro', image: '/assets/avatars/perro.png', tone: 'blue' },
  { id: 'conejo', label: 'Conejo', image: '/assets/avatars/conejo.png', tone: 'mint' },
  { id: 'pinguino', label: 'Pingüino', image: '/assets/avatars/pinguino.png', tone: 'blue' },
  { id: 'buho', label: 'Búho', image: '/assets/avatars/buho.png', tone: 'yellow' },
  { id: 'mapache', label: 'Mapache', image: '/assets/avatars/mapache.png', tone: 'lilac' },
  { id: 'koala', label: 'Koala', image: '/assets/avatars/koala.png', tone: 'mint' },
  { id: 'leon', label: 'León', image: '/assets/avatars/leon.png', tone: 'yellow' },
];

export function findChildAvatar(id) {
    return AVATARS.find((avatar) => avatar.id === id);
}
