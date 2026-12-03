// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getChildAchievements, getChildProgress } from '../../services/api.js';
import LearningTrophies from './LearningTrophies.jsx';

vi.mock('../../services/api.js', () => ({
  getChildAchievements: vi.fn(),
  getChildProgress: vi.fn()
}));

const empty = { progress: { xp: 0, gems: 0, completedLevelIds: [] } };
const contact = {
  id: 'desconocidos', title: 'Contacto seguro', conditionLabel: 'Completa la primera misión.'
};

const pending = { achievements: [{ ...contact, unlocked: false }] };
const unlocked = { achievements: [{ ...contact, unlocked: true }] };

beforeEach(() => {
  vi.resetAllMocks();
  getChildProgress.mockResolvedValue(empty);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('carga condiciones del servidor y actualiza el logro sin confiar en el almacenamiento local', async () => {
  const user = userEvent.setup();
  localStorage.setItem('achievements', JSON.stringify(unlocked));
  getChildAchievements.mockResolvedValueOnce(pending).mockResolvedValueOnce(unlocked);
  getChildProgress.mockResolvedValueOnce(empty)
    .mockResolvedValueOnce({ progress: { xp: 50, gems: 20, completedLevelIds: ['desconocidos'] } });
  render(<LearningTrophies onAccessError={vi.fn()} />);

  expect(screen.getByRole('status').textContent).toContain('Cargando');
  expect(await screen.findByText('Pendiente')).toBeTruthy();
  expect(screen.getByText(contact.conditionLabel)).toBeTruthy();
  expect(screen.queryByText('Obtenido')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Actualizar' }));
  expect(await screen.findByText('Obtenido')).toBeTruthy();
  expect(screen.getByText('50 XP')).toBeTruthy();
});

it.each([undefined, 500])('permite reintentar un error (%s) y distingue una sala vacía', async status => {
  const user = userEvent.setup();
  getChildAchievements.mockRejectedValueOnce(Object.assign(new Error('service unavailable'), { status }))
    .mockResolvedValueOnce({ achievements: [] });
  render(<LearningTrophies onAccessError={vi.fn()} />);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('list')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Todavía no hay trofeos disponibles.')).toBeTruthy();
});

it('descarta una respuesta tardía del perfil anterior', async () => {
  let resolveOld;
  let oldSignal;
  getChildAchievements.mockImplementationOnce(({ signal }) => {
    oldSignal = signal;
    return new Promise(resolve => { resolveOld = resolve; });
  }).mockResolvedValueOnce(pending);
  const onAccessError = vi.fn();
  const { rerender } = render(<LearningTrophies key="perfil-1" onAccessError={onAccessError} />);

  rerender(<LearningTrophies key="perfil-2" onAccessError={onAccessError} />);
  expect(oldSignal.aborted).toBe(true);
  expect(await screen.findByText('Pendiente')).toBeTruthy();
  await act(async () => resolveOld(unlocked));
  expect(screen.queryByText('Obtenido')).toBeNull();
  expect(screen.getByText('Pendiente')).toBeTruthy();
});
