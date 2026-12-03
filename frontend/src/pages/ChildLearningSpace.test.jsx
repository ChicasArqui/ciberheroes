// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChildLearningSpace from './ChildLearningSpace.jsx';
import { getChildAchievements, getChildProgress, getLatestChildMissionAttempt, startChildMission, submitChildMissionAnswer } from '../services/api.js';

vi.mock('../services/api.js', async (importOriginal) => ({
  ...await importOriginal(),
  getChildAchievements: vi.fn(),
  getChildProgress: vi.fn(),
  getLatestChildMissionAttempt: vi.fn(),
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
  id: 'intento-1', status: 'ACTIVE', revision: 0, shieldsRemaining: 2, lastFeedback: null, currentQuestion: question
};

function showSpace({
  onChangeProfile = vi.fn(),
  onOpenHero = vi.fn(),
  onOpenShop = vi.fn(),
  onExit = vi.fn(),
  catalog = modules,
  loadStatus = 'success',
  onRetry = vi.fn()
} = {}) {
  const onRefresh = vi.fn();
  render(
    <ChildLearningSpace
      profile={{ nickname: 'Pipo', avatarId: 'zorro' }} modules={catalog} loadStatus={loadStatus}
      onRefresh={onRefresh} onChangeProfile={onChangeProfile} onOpenHero={onOpenHero}
      onOpenShop={onOpenShop} onExit={onExit} onRetry={onRetry}
    />
  );
  return onRefresh;
}

beforeEach(() => {
  vi.resetAllMocks();
  getLatestChildMissionAttempt.mockResolvedValue({ attempt: null });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openContactModule(user) {
  await user.click(screen.getByRole('button', { name: 'Explorar Mapa' }));
  await user.click(screen.getByRole('button', { name: /Mundo 1 Contacto seguro/ }));
}

describe('mapa y misión infantil', () => {
  const homeMapButtons = ['Explorar Mapa', 'Ver mapa completo'];

  it('mantiene el logo de CiberHéroes en Inicio y Mapa', async () => {
    const user = userEvent.setup();
    showSpace();

    const expectBrand = () => {
      const brand = screen.getByRole('complementary').querySelector('.learning-brand');
      expect(brand.textContent).toContain('CiberHéroes.');
      expect(brand.textContent).toContain('⭐ Espacio del Héroe ⭐');
      expect(brand.querySelector('.learning-brand-shield svg').getAttribute('aria-hidden')).toBe('true');
    };

    expectBrand();
    await user.click(screen.getByRole('button', { name: '2. Mapa' }));
    expectBrand();
  });

  it.each([...homeMapButtons, '2. Mapa'])('muestra las cuatro islas y sus estados al pulsar %s', async (entry) => {
    const user = userEvent.setup();
    const catalog = [
      { id: 'contacto-seguro', title: 'Contacto seguro', states: ['COMPLETED', 'AVAILABLE', 'LOCKED'] },
      { id: 'contrasenas', title: 'Contraseñas', states: ['LOCKED'] },
      { id: 'privacidad', title: 'Privacidad', states: ['LOCKED'] },
      { id: 'phishing', title: 'Phishing', states: ['LOCKED'] }
    ].map(({ id, title, states }) => ({
      id, title, levels: states.map((state, index) => ({ id: `${id}-${index}`, state }))
    }));
    showSpace({ catalog });
    await user.click(screen.getByRole('button', { name: entry }));

    expect(screen.getByText('1/6')).toBeTruthy();
    const contact = screen.getByRole('button', { name: /Mundo 1 Contacto seguro/ });
    expect(contact.disabled).toBe(false);
    expect(contact.querySelectorAll('.learning-crown')).toHaveLength(3);
    expect(contact.querySelectorAll('.learning-crown.completed')).toHaveLength(1);

    const assets = [
      [/Mundo 1 Contacto seguro/, 'contacto-seguro.png'],
      [/Mundo 2 Contraseñas/, 'castillo-de-claves.png'],
      [/Mundo 3 Privacidad/, 'bosque-de-huellas.png'],
      [/Mundo 4 Phishing/, 'cazador-de-anzuelos.png']
    ];
    assets.forEach(([name, image], index) => {
      const island = screen.getByRole('button', { name });
      expect(island.disabled).toBe(index > 0);
      expect(island.querySelector('img').getAttribute('src')).toBe(`/assets/worlds/${image}`);
    });
    const map = contact.closest('.learning-island-map');
    expect(map.querySelectorAll('path[stroke-dasharray="4 13"]')).toHaveLength(3);
  });

  it.each(homeMapButtons)('permite abrir el mapa con %s mientras carga el catálogo', async (entry) => {
    const user = userEvent.setup();
    const profile = { nickname: 'Pipo', avatarId: 'zorro' };
    const { rerender } = render(
      <ChildLearningSpace profile={profile} modules={[]} loadStatus="loading" />
    );
    await user.click(screen.getByRole('button', { name: entry }));
    expect(screen.getByRole('heading', { level: 1, name: 'Mapa de aventuras' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Cargando tus aventuras');

    rerender(<ChildLearningSpace profile={profile} modules={modules} loadStatus="success" />);
    expect(screen.getByRole('button', { name: /Mundo 1 Contacto seguro/ }).disabled).toBe(false);
  });

  it.each(['empty', 'error'])('muestra un estado informativo para el catálogo %s en vez del mapa', async (loadStatus) => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    showSpace({ catalog: loadStatus === 'empty' ? [] : modules, loadStatus, onRetry });
    await user.click(screen.getByRole('button', { name: 'Ver mapa completo' }));

    const heading = screen.getByRole('heading', { level: 1, name: 'Mapa de aventuras' });
    expect(heading.closest('.learning-map-page').querySelector('.learning-island-map')).toBeNull();
    if (loadStatus === 'empty') {
      expect(screen.getByRole('status').textContent).toContain('Todavía no hay aventuras disponibles');
    } else {
      expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus aventuras');
      await user.click(screen.getByRole('button', { name: 'Reintentar' }));
      expect(onRetry).toHaveBeenCalledOnce();
    }
  });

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
    const onOpenHero = vi.fn();
    const onOpenShop = vi.fn();
    const onExit = vi.fn();
    showSpace({ onChangeProfile, onOpenHero, onOpenShop, onExit });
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
      .getByRole('button', { name: 'Mi héroe' }));
    expect(onOpenHero).toHaveBeenCalledOnce();

    await user.click(toggle);
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación móvil' }))
      .getByRole('button', { name: 'Tienda Mágica' }));
    expect(onOpenShop).toHaveBeenCalledOnce();

    await user.click(toggle);
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación móvil' }))
      .getByRole('button', { name: 'Cambiar Perfil' }));
    expect(onChangeProfile).toHaveBeenCalledOnce();

    await user.click(toggle);
    await user.click(within(screen.getByRole('navigation', { name: 'Navegación móvil' }))
      .getByRole('button', { name: 'Cerrar sesión' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('habilita Mi Héroe, Tienda y Trofeos y mantiene bloqueados los niveles pendientes', async () => {
    const user = userEvent.setup();
    const onOpenHero = vi.fn();
    const onOpenShop = vi.fn();
    showSpace({ onOpenHero, onOpenShop });
    expect(screen.getByRole('region', { name: 'Progreso del CiberHéroe' })).toBeTruthy();
    const hero = screen.getByRole('button', { name: /Mi Héroe/i });
    expect(hero.disabled).toBe(false);
    await user.click(hero);
    expect(onOpenHero).toHaveBeenCalledOnce();
    const shop = screen.getByRole('button', { name: /Tienda Mágica/ });
    expect(shop.disabled).toBe(false);
    await user.click(shop);
    expect(onOpenShop).toHaveBeenCalledOnce();
    getChildAchievements.mockResolvedValue({ achievements: [], revision: 'revision-1' });
    getChildProgress.mockResolvedValue({
      progress: { xp: 0, gems: 0, completedLevelIds: [] },
      revision: 'revision-1'
    });
    const trophies = screen.getByRole('button', { name: /Sala de Trofeos/ });
    expect(trophies.disabled).toBe(false);
    await user.click(trophies);
    expect(await screen.findByText('Todavía no hay trofeos disponibles.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '1. Inicio' }));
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
        attempt: { ...attempt, revision: 1, status: 'PASSED', currentQuestion: null },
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
    expect(screen.getByText('Escudos: 2')).toBeTruthy();
    expect(screen.queryByText(/Ganaste/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reintentar respuesta' }));
    expect(await screen.findByText('Ganaste 50 XP y 20 gemas.')).toBeTruthy();
    expect(submitChildMissionAnswer.mock.calls[1]).toEqual(submitChildMissionAnswer.mock.calls[0]);
    expect(submitChildMissionAnswer.mock.calls[0][1]).toEqual({
      questionId: question.id, optionId: 'pedir-ayuda', expectedRevision: 0, requestId: expect.any(String)
    });
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(onRefresh).toHaveBeenCalledWith({ background: false });
  });

  it('conserva la confirmación del reintento y continúa desde la revisión vigente', async () => {
    const user = userEvent.setup();
    const receipt = {
      attempt: {
        ...attempt, revision: 1,
        currentQuestion: { ...question, id: 'segunda', text: 'Pregunta intermedia' }
      },
      correct: true,
      feedback: 'La primera respuesta quedó guardada.',
      reward: { xp: 0, gems: 0, firstCompletion: false }
    };
    const latest = {
      ...attempt, revision: 3, shieldsRemaining: 1,
      currentQuestion: { ...question, id: 'tercera', text: 'Pregunta vigente' },
      lastFeedback: { text: 'Respuesta guardada en otra pestaña.' }
    };
    getLatestChildMissionAttempt.mockResolvedValueOnce({ attempt })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ attempt: latest });
    submitChildMissionAnswer.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(receipt);
    const onRefresh = showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    await user.click(await screen.findByRole('button', { name: 'Pedir ayuda' }));
    await user.click(await screen.findByRole('button', { name: 'Reintentar respuesta' }));
    expect(await screen.findByText(receipt.feedback)).toBeTruthy();
    expect(submitChildMissionAnswer.mock.calls[1]).toEqual(submitChildMissionAnswer.mock.calls[0]);

    await user.click(screen.getByRole('button', { name: 'Continuar aventura' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(receipt.feedback)).toBeTruthy();
    expect(screen.queryByText('Pregunta intermedia')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Continuar aventura' }));
    expect(await screen.findByText('Pregunta vigente')).toBeTruthy();
    expect(screen.getByText('Escudos: 1')).toBeTruthy();
    expect(screen.queryByText('Pregunta intermedia')).toBeNull();
    expect(getLatestChildMissionAttempt.mock.calls).toEqual(Array(3).fill(['desconocidos']));
    expect(startChildMission).not.toHaveBeenCalled();
    expect(submitChildMissionAnswer).toHaveBeenCalledTimes(2);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('permite reenviar la respuesta pendiente tras volver al módulo y reabrir la misión', async () => {
    const user = userEvent.setup();
    const saved = {
      ...attempt, revision: 1,
      currentQuestion: { ...question, id: 'segunda', text: 'Siguiente pregunta' }
    };
    getLatestChildMissionAttempt
      .mockResolvedValueOnce({ attempt })
      .mockResolvedValueOnce({ attempt })
      .mockResolvedValueOnce({ attempt: saved });
    submitChildMissionAnswer.mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ attempt: saved, correct: true, feedback: 'Respuesta guardada.' });
    showSpace();

    await openContactModule(user);
    const levelButton = { name: /Contacto con desconocidos.*Disponible/ };
    await user.click(screen.getByRole('button', levelButton));
    await user.click(await screen.findByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByRole('button', { name: 'Reintentar respuesta' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Volver al módulo' }));
    await user.click(screen.getByRole('button', levelButton));
    const retry = await screen.findByRole('button', { name: 'Reintentar respuesta' });
    expect(retry.disabled).toBe(false);
    expect(screen.getByRole('alert').textContent).toContain('respuesta pendiente');
    expect(screen.getByRole('button', { name: 'Pedir ayuda' }).disabled).toBe(true);

    await user.click(retry);
    expect(await screen.findByText('Respuesta guardada.')).toBeTruthy();
    expect(submitChildMissionAnswer).toHaveBeenCalledTimes(2);
    expect(submitChildMissionAnswer.mock.calls[1]).toEqual(submitChildMissionAnswer.mock.calls[0]);
    await user.click(screen.getByRole('button', { name: 'Continuar aventura' }));
    expect(await screen.findByText('Siguiente pregunta')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedir ayuda' }).disabled).toBe(false);
  });

  it('sincroniza la pestaña desactualizada y solo usa la revisión nueva al volver a responder', async () => {
    const user = userEvent.setup();
    const current = {
      ...attempt, revision: 1, shieldsRemaining: 1,
      lastFeedback: { questionId: question.id, optionId: 'contar', correct: false, text: 'Protege tus datos.' }
    };
    startChildMission.mockResolvedValue({ attempt });
    submitChildMissionAnswer
      .mockRejectedValueOnce(Object.assign(new Error('QUESTION_NOT_CURRENT'), {
        status: 409, code: 'QUESTION_NOT_CURRENT', attempt: current
      }))
      .mockResolvedValueOnce({
        attempt: { ...current, revision: 2, status: 'PASSED', currentQuestion: null },
        correct: true, feedback: 'Bien hecho.'
      });
    showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    expect(await screen.findByText('Escudos: 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByText('Escudos: 1')).toBeTruthy();
    expect(screen.getByText('Última respuesta: Protege tus datos.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reintentar respuesta' })).toBeNull();
    expect(submitChildMissionAnswer).toHaveBeenCalledOnce();
    expect(startChildMission).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByText('Bien hecho.')).toBeTruthy();
    const [stale, fresh] = submitChildMissionAnswer.mock.calls.map(([, request]) => request);
    expect(stale.expectedRevision).toBe(0);
    expect(fresh.expectedRevision).toBe(1);
    expect(fresh.requestId).not.toBe(stale.requestId);
  });

  it('envía expectedRevision en el JSON y conserva el intento autorizado del HTTP 409', async () => {
    const { submitChildMissionAnswer: send } = await vi.importActual('../services/api.js');
    const current = { ...attempt, revision: 1, shieldsRemaining: 1 };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: 'QUESTION_NOT_CURRENT', attempt: current
    }), { status: 409, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    const request = { questionId: question.id, optionId: 'pedir-ayuda', requestId: 'respuesta-1', expectedRevision: 0 };

    await expect(send(attempt.id, request))
      .rejects.toMatchObject({ status: 409, code: 'QUESTION_NOT_CURRENT', attempt: current });
    expect(fetch).toHaveBeenCalledWith(`/api/child/learning/attempts/${attempt.id}/answers`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(request), credentials: 'include' }));
  });

  it('muestra el fallo, reanuda con los escudos guardados y permite volver a jugar tras agotarlos', async () => {
    const user = userEvent.setup();
    const resumed = {
      ...attempt,
      revision: 1,
      shieldsRemaining: 1,
      lastFeedback: { questionId: question.id, optionId: 'contar', correct: false, text: 'Protege tus datos.' }
    };
    getLatestChildMissionAttempt.mockResolvedValueOnce({ attempt: resumed });
    startChildMission.mockResolvedValueOnce({ attempt });
    submitChildMissionAnswer.mockResolvedValueOnce({
      attempt: { ...resumed, revision: 2, status: 'EXHAUSTED', currentQuestion: null, shieldsRemaining: 0 },
      correct: false,
      feedback: 'Protege tus datos.',
      reward: { xp: 0, gems: 0, firstCompletion: false }
    });
    showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    expect(await screen.findByText('Escudos: 1')).toBeTruthy();
    expect(screen.getByText(/Última respuesta: Protege tus datos/)).toBeTruthy();
    expect(getLatestChildMissionAttempt).toHaveBeenCalledWith('desconocidos');
    expect(startChildMission).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(await screen.findByRole('heading', { name: '¡Recarga tus escudos!' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Protege tus datos.');
    expect(screen.queryByText(/Ganaste/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Volver a intentar' }));
    expect(await screen.findByText('Escudos: 2')).toBeTruthy();
    expect(startChildMission).toHaveBeenCalledOnce();
  });

  it('muestra un intento ya completado al volver a abrirlo y solo crea otro al pedirlo', async () => {
    const user = userEvent.setup();
    const saved = { ...attempt, status: 'PASSED', revision: 1, currentQuestion: null };
    getLatestChildMissionAttempt.mockResolvedValue({ attempt: saved });
    startChildMission.mockResolvedValue({ attempt });
    showSpace();

    await openContactModule(user);
    await user.click(screen.getByRole('button', { name: /Contacto con desconocidos.*Disponible/ }));
    expect(await screen.findByRole('heading', { name: '¡Misión completada!' })).toBeTruthy();
    expect(screen.queryByText(/Ganaste/)).toBeNull();
    expect(startChildMission).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Jugar otra vez' }));
    expect(await screen.findByText('¿Qué harías?')).toBeTruthy();
    expect(startChildMission).toHaveBeenCalledWith('desconocidos');
  });
});

it('abre el siguiente módulo solo cuando el mapa confirmado habilita el nivel', async () => {
  const user = userEvent.setup();
  const contact = { id: 'pedir-ayuda', title: 'Pedir ayuda', objective: 'Buscar apoyo.', state: 'AVAILABLE' };
  const passwords = { id: 'contrasenas', title: 'Tu contraseña es un secreto', state: 'LOCKED' };
  const makeCatalog = (first, second) => [
    { id: 'contacto-seguro', title: 'Contacto seguro', levels: [first] },
    { id: 'contrasenas', title: 'Contraseñas', levels: [second] }
  ];
  const profile = { nickname: 'Pipo', avatarId: 'zorro' };
  const onRefresh = vi.fn();
  const props = { profile, onRefresh, loadStatus: 'success' };
  const displayed = { ...attempt, currentQuestion: {
    ...question, scene: { ...question.scene, addressText: 'premios.example' }
  } };
  const secondAttempt = { ...displayed, id: 'intento-2' };
  startChildMission.mockResolvedValueOnce({ attempt: displayed }).mockResolvedValueOnce({ attempt: secondAttempt });
  for (const finished of [displayed, secondAttempt]) {
    submitChildMissionAnswer.mockResolvedValueOnce({
      attempt: { ...finished, status: 'PASSED', revision: 1, currentQuestion: null },
      correct: true, feedback: 'Bien hecho.'
    });
  }

  const { rerender } = render(<ChildLearningSpace {...props} modules={makeCatalog(contact, passwords)} />);
  await openContactModule(user);
  await user.click(screen.getByRole('button', { name: /Pedir ayuda.*Disponible/ }));
  expect(await screen.findByText('Buscar apoyo.')).toBeTruthy();
  const address = screen.getByText('premios.example');
  expect(address.closest('a')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
  expect(await screen.findByRole('heading', { name: '¡Misión completada!' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Siguiente nivel' })).toBeNull();

  rerender(<ChildLearningSpace {...props} modules={makeCatalog(
    { ...contact, state: 'COMPLETED' }, { ...passwords, state: 'AVAILABLE' }
  )} />);
  await user.click(screen.getByRole('button', { name: 'Siguiente nivel' }));
  expect(startChildMission.mock.calls).toEqual([['pedir-ayuda'], ['contrasenas']]);
  expect(await screen.findByRole('heading', { name: passwords.title })).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
  expect(await screen.findByRole('heading', { name: '¡Misión completada!' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Siguiente nivel' })).toBeNull();
});

it('Siguiente nivel inicia un repaso cuando el nivel de otro módulo ya está completado', async () => {
  const user = userEvent.setup();
  const contact = { id: 'pedir-ayuda', title: 'Pedir ayuda', state: 'COMPLETED' };
  const passwords = { id: 'contrasenas', title: 'Tu contraseña es un secreto', state: 'COMPLETED' };
  const catalog = [
    { id: 'contacto-seguro', title: 'Contacto seguro', levels: [contact] },
    { id: 'contrasenas', title: 'Contraseñas', levels: [passwords] }
  ];
  getLatestChildMissionAttempt.mockResolvedValueOnce({
    attempt: { ...attempt, status: 'PASSED', currentQuestion: null }
  });
  startChildMission.mockResolvedValueOnce({ attempt: {
    ...attempt, id: 'repaso', currentQuestion: { ...question, text: 'Pregunta de repaso' }
  } });
  showSpace({ catalog });

  await openContactModule(user);
  await user.click(screen.getByRole('button', { name: 'Pedir ayuda Completado' }));
  await user.click(await screen.findByRole('button', { name: 'Siguiente nivel' }));

  expect(await screen.findByRole('heading', { name: passwords.title })).toBeTruthy();
  expect(screen.getByText('Pregunta de repaso')).toBeTruthy();
  expect(getLatestChildMissionAttempt.mock.calls).toEqual([[contact.id]]);
  expect(startChildMission.mock.calls).toEqual([[passwords.id]]);
});
