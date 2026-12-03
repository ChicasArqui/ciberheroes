// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChildLearningSpace from './ChildLearningSpace.jsx';
import { startChildMission, submitChildMissionAnswer } from '../services/api.js';

vi.mock('../services/api.js', async (importOriginal) => ({
  ...await importOriginal(),
  startChildMission: vi.fn(),
  submitChildMissionAnswer: vi.fn()
}));

const modules = [{
  id: 'contacto-seguro', title: 'Contacto seguro', levels: [
    { id: 'desconocidos', title: 'Contacto con desconocidos', state: 'AVAILABLE' },
    { id: 'regalos', title: 'Regalos falsos', state: 'LOCKED' }
  ]
}];

const question = {
  id: 'invitacion', text: '¿Qué harías?', scene: { title: 'Una invitación', message: '¿En qué colegio estudias?' },
  options: [{ id: 'pedir-ayuda', text: 'Pedir ayuda' }], hints: ['Piensa si conoces a quien te escribe.']
};

const attempt = {
  id: 'intento-1', status: 'ACTIVE', shieldsRemaining: 2, lastFeedback: null, currentQuestion: question
};

function showSpace({ onChangeProfile = vi.fn(), onExit = vi.fn() } = {}) {
  const onRefresh = vi.fn();
  render(
    <ChildLearningSpace
      profile={{ nickname: 'Pipo', avatarId: 'zorro' }} modules={modules} loadStatus="success"
      onRefresh={onRefresh} onChangeProfile={onChangeProfile} onExit={onExit}
    />
  );
  return onRefresh;
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openContactModule(user) {
  await user.click(screen.getByRole('button', { name: 'Explorar Mapa' }));
  await user.click(screen.getByRole('button', { name: /Mundo 1 Contacto seguro/ }));
}

describe('mapa y misión infantil', () => {
  it('navega desde Inicio al módulo y desde el mapa a la misión, reiniciando el desplazamiento central', async () => {
    const user = userEvent.setup();
    startChildMission.mockResolvedValue({ attempt });
    showSpace();

    const homeButton = screen.getByRole('button', { name: /Contacto seguro/ });
    const content = homeButton.closest('.learning-view-content');
    content.scrollTop = 150;
    await user.click(homeButton);
    expect(content.scrollTop).toBe(0);
    expect(content.closest('.learning-fullscreen')).toBeTruthy();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByRole('link', { name: 'CiberHéroes, inicio' })).toBeTruthy();

    content.scrollTop = 175;
    await user.click(screen.getByRole('button', { name: 'Volver al mapa' }));
    expect(content.scrollTop).toBe(0);
    expect(content.closest('.learning-fullscreen')).toBeNull();
    expect(screen.getByRole('complementary')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Mundo 1 Contacto seguro/ }));

    content.scrollTop = 200;
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    const heading = await screen.findByRole('heading', { name: 'Contacto con desconocidos' });
    expect(document.activeElement).toBe(heading);
    expect(content.scrollTop).toBe(0);
    expect(screen.queryByRole('complementary')).toBeNull();

    content.scrollTop = 220;
    await user.click(screen.getByRole('button', { name: 'Volver al módulo' }));
    expect(content.scrollTop).toBe(0);
    expect(screen.getByRole('heading', { name: 'Lecciones del módulo' })).toBeTruthy();
  });

  it('ofrece navegación, cambio de perfil y cierre de sesión desde el menú móvil', async () => {
    const user = userEvent.setup();
    const onChangeProfile = vi.fn();
    const onExit = vi.fn();
    showSpace({ onChangeProfile, onExit });
    await openContactModule(user);

    const toggle = screen.getByRole('button', { name: 'Menú de aventuras' });
    await user.click(toggle);
    const menu = within(screen.getByRole('navigation', { name: 'Navegación móvil' }));
    await user.click(menu.getByRole('button', { name: 'Mapa' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mapa de aventuras' })).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(toggle);
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(toggle);
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación móvil' }))
      .getByRole('button', { name: 'Cambiar Perfil' }));
    expect(onChangeProfile).toHaveBeenCalledOnce();

    await user.click(toggle);
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación móvil' }))
      .getByRole('button', { name: 'Cerrar sesión' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('respeta el bloqueo y mantiene visibles las secciones reservadas', async () => {
    const user = userEvent.setup();
    showSpace();
    expect(screen.getByRole('region', { name: 'Progreso del CiberHéroe' })).toBeTruthy();
    for (const name of [/Mi Héroe/, /Tienda Mágica/, /Sala de Trofeos/]) {
      expect(screen.getByRole('button', { name }).disabled).toBe(true);
    }
    await openContactModule(user);
    const locked = screen.getByRole('button', { name: /Regalos falsos.*Bloqueado/ });
    expect(locked.disabled).toBe(true);
    await user.click(locked);
    expect(startChildMission).not.toHaveBeenCalled();
  });

  it('muestra los datos del servidor y reintenta una respuesta con el mismo requestId', async () => {
    const user = userEvent.setup();
    startChildMission.mockResolvedValue({ attempt });
    submitChildMissionAnswer.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        attempt: { ...attempt, status: 'PASSED', currentQuestion: null },
        correct: true, feedback: 'Protegiste tus datos.', reward: { xp: 50, gems: 20, firstCompletion: true }
      });
    const onRefresh = showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    expect(startChildMission).toHaveBeenCalledWith('desconocidos');
    expect(await screen.findByText('Escudos: 2')).toBeTruthy();
    expect(screen.getByText('¿En qué colegio estudias?')).toBeTruthy();
    expect(screen.getByText('Pista de Pipo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/Ganaste/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reintentar respuesta' }));
    expect(await screen.findByText('Ganaste 50 XP y 20 gemas.')).toBeTruthy();
    expect(submitChildMissionAnswer.mock.calls[1]).toEqual(submitChildMissionAnswer.mock.calls[0]);
    expect(submitChildMissionAnswer.mock.calls[0][1].requestId).toEqual(expect.any(String));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('muestra el fallo, reanuda con los escudos guardados y permite volver a jugar tras agotarlos', async () => {
    const user = userEvent.setup();
    const resumed = {
      ...attempt,
      shieldsRemaining: 1,
      lastFeedback: { questionId: question.id, optionId: 'contar', correct: false, text: 'Protege tus datos.' }
    };
    startChildMission.mockResolvedValueOnce({ attempt: resumed }).mockResolvedValueOnce({ attempt });
    submitChildMissionAnswer.mockResolvedValueOnce({
      attempt: { ...resumed, status: 'EXHAUSTED', currentQuestion: null, shieldsRemaining: 0 },
      correct: false,
      feedback: 'Protege tus datos.',
      reward: { xp: 0, gems: 0, firstCompletion: false }
    });
    showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    expect(await screen.findByText('Escudos: 1')).toBeTruthy();
    expect(screen.getByText(/Última respuesta: Protege tus datos/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByRole('heading', { name: '¡Recarga tus escudos!' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Protege tus datos.');
    expect(screen.queryByText(/Ganaste/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(await screen.findByText('Escudos: 2')).toBeTruthy();
    expect(startChildMission).toHaveBeenCalledTimes(2);
  });
});
