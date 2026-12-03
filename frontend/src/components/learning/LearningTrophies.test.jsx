// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getChildAchievements, getChildProgress } from '../../services/api.js';
import LearningTrophies from './LearningTrophies.jsx';

vi.mock('../../services/api.js', () => ({
  getChildAchievements: vi.fn(),
  getChildProgress: vi.fn()
}));

const empty = { revision: 'r1', progress: { xp: 0, gems: 0, completedLevelIds: [] } };
const earned = { revision: 'r2', progress: { xp: 50, gems: 20, completedLevelIds: ['desconocidos'] } };
const contact = {
  id: 'desconocidos', title: 'Contacto seguro', conditionLabel: 'Completa la primera misión.'
};

const pending = { revision: 'r1', achievements: [{ ...contact, unlocked: false }] };
const unlocked = { revision: 'r2', achievements: [{ ...contact, unlocked: true }] };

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
  getChildProgress.mockResolvedValueOnce(empty).mockResolvedValueOnce(earned);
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
    .mockResolvedValueOnce({ revision: 'r1', achievements: [] });
  render(<LearningTrophies onAccessError={vi.fn()} />);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('list')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Todavía no hay trofeos disponibles.')).toBeTruthy();
});

it('descarta lecturas de revisiones distintas y solo muestra un par coherente', async () => {
  let resolveProgress;
  getChildAchievements.mockResolvedValue(unlocked);
  getChildProgress.mockResolvedValueOnce(empty)
    .mockImplementationOnce(() => new Promise(resolve => { resolveProgress = resolve; }));
  render(<LearningTrophies onAccessError={vi.fn()} />);

  await waitFor(() => expect(getChildProgress).toHaveBeenCalledTimes(2));
  expect(screen.getByRole('status').textContent).toContain('Cargando');
  expect(screen.queryByText('Obtenido')).toBeNull();
  expect(screen.queryByText('0 XP')).toBeNull();

  await act(async () => resolveProgress(earned));
  expect(await screen.findByText('Obtenido')).toBeTruthy();
  expect(screen.getByText('50 XP')).toBeTruthy();
});

it('detiene las lecturas si las revisiones siguen cambiando y deja reintentar', async () => {
  getChildAchievements.mockResolvedValue(unlocked);
  render(<LearningTrophies onAccessError={vi.fn()} />);

  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(getChildAchievements).toHaveBeenCalledTimes(3);
  expect(getChildProgress).toHaveBeenCalledTimes(3);
  expect(screen.queryByText('Obtenido')).toBeNull();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
});

it('mantiene el foco en Actualizar al activarlo con Enter durante la carga', async () => {
  const user = userEvent.setup();
  let resolveProgress;
  getChildAchievements.mockResolvedValueOnce(pending).mockResolvedValueOnce(unlocked);
  getChildProgress.mockResolvedValueOnce(empty)
    .mockImplementationOnce(() => new Promise(resolve => { resolveProgress = resolve; }));
  render(<LearningTrophies onAccessError={vi.fn()} />);
  await screen.findByText('Pendiente');

  const update = screen.getByRole('button', { name: 'Actualizar' });
  update.focus();
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(update);
  expect(update.getAttribute('aria-disabled')).toBe('true');
  await user.keyboard('{Enter}');
  expect(getChildProgress).toHaveBeenCalledTimes(2);
  await act(async () => resolveProgress(earned));
  expect(await screen.findByText('Obtenido')).toBeTruthy();
  expect(document.activeElement).toBe(update);
  expect(update.getAttribute('aria-disabled')).toBe('false');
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
