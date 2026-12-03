// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChildAccessPage from './ChildAccessPage.jsx';
import * as api from '../services/api.js';

vi.mock('../services/api.js', async (importOriginal) => ({
  ...await importOriginal(),
  getChildSession: vi.fn(),
  getChildLearningMap: vi.fn(),
  getChildProfile: vi.fn(),
  getChildAccessories: vi.fn(),
  getChildShop: vi.fn(),
  redeemChildAccessory: vi.fn(),
  updateChildProfilePersonalization: vi.fn(),
  getChildProgress: vi.fn(),
  getChildAchievements: vi.fn(),
  getLatestChildMissionAttempt: vi.fn(),
  startChildMission: vi.fn(),
  submitChildMissionAnswer: vi.fn(),
  selectChildFamily: vi.fn(),
  loginChild: vi.fn(),
  changeChildPin: vi.fn(),
  logoutChild: vi.fn()
}));

function learningMap(...levels) {
  return {
    catalogVersion: 'mapa-demo-1',
    progress: { xp: 0, gems: 0, completedLevelIds: [] },
    modules: levels.length ? [{
      id: 'mapa',
      title: 'Mapa de prueba',
      order: 1,
      levels: levels.map(({ id, title, state = 'AVAILABLE' }, index) => ({
        id: String(id),
        title,
        order: index + 1,
        state
      }))
    }] : []
  };
}

async function openMapLessonList() {
  fireEvent.click(await screen.findByRole('button', { name: 'Explorar Mapa' }));
  fireEvent.click(screen.getByRole('button', { name: /Mundo 1 Mapa de prueba/ }));
}

const unauthenticated = () => Object.assign(
  new Error('CHILD_AUTHENTICATION_REQUIRED'),
  { code: 'CHILD_AUTHENTICATION_REQUIRED', status: 401 }
);

describe('CIB-22 observation contracts', () => {

  it.each([
    ['login', 1],
    ['login', 2],
    ['pin-change', 1],
    ['pin-change', 2]
  ])(
    'preserves confirmation after %s with %s session failures',
    async (source, failures) => {
      const user = userEvent.setup();
      const profile = {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false
      };

      api.selectChildFamily.mockResolvedValue({
        profiles: [profile]
      });

      api.loginChild.mockResolvedValue({});
      api.changeChildPin.mockResolvedValue({});

      api.getChildSession.mockRejectedValueOnce(
        unauthenticated()
      );

      if (source === 'pin-change') {
        api.getChildSession.mockResolvedValueOnce({
          profile: {
            ...profile,
            mustChangePin: true
          }
        });
      }

      for (let i = 0; i < failures; i++) {
        api.getChildSession.mockRejectedValueOnce(
          new TypeError('Network failure')
        );
      }

      api.getChildSession.mockResolvedValueOnce({
        profile
      });

      render(<ChildAccessPage onExit={vi.fn()} />);

      await user.type(
        await screen.findByLabelText(/C.digo familiar/),
        'AB23CD45'
      );

      await user.click(
        screen.getByRole('button', { name: 'Continuar' })
      );

      await user.click(
        await screen.findByRole('button', { name: /Pipo/ })
      );

      await user.type(
        screen.getByLabelText(/^PIN de seis/),
        source === 'login' ? '654321' : '123456'
      );

      await user.click(
        screen.getByRole('button', {
          name: 'Entrar a mi aventura'
        })
      );

      if (source === 'pin-change') {
        await user.type(
          await screen.findByLabelText(/Nuevo PIN de seis/),
          '654321'
        );

        await user.type(
          screen.getByLabelText(/Repite tu nuevo PIN/),
          '654321'
        );

        await user.click(
          screen.getByRole('button', { name: 'Guardar PIN' })
        );
      }

      for (let i = 0; i < failures; i++) {
        const retry = await screen.findByRole(
          'button',
          { name: 'Reintentar' }
        );

        expect(api.getChildLearningMap).not.toHaveBeenCalled();

        await user.click(retry);
      }

      const heading = await screen.findByRole('heading', {
        name: /Acceso confirmado/
      });

      expect(heading).toBeTruthy();
      expect(document.activeElement).toBe(heading);

      expect(api.loginChild).toHaveBeenCalledTimes(1);

      expect(api.changeChildPin).toHaveBeenCalledTimes(
        source === 'pin-change' ? 1 : 0
      );

      expect(api.getChildSession).toHaveBeenCalledTimes(
        failures + (source === 'pin-change' ? 3 : 2)
      );

      expect(api.getChildLearningMap).not.toHaveBeenCalled();

      await user.click(
        screen.getByRole('button', {
          name: 'Ver mis aventuras'
        })
      );

      await waitFor(() => {
        expect(api.getChildLearningMap).toHaveBeenCalledTimes(1);
      });
    }
  );


  it.each([
    new TypeError('Network failure'),
    Object.assign(new Error('Server failure'), { status: 500 })
  ])('retries session verification after a failure', async (error) => {
    const user = userEvent.setup();

    api.getChildSession
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({
        profile: {
          id: 'profile-1',
          nickname: 'Pipo',
          mustChangePin: false
        }
      });

    render(<ChildAccessPage onExit={vi.fn()} />);

    await screen.findByRole('alert');
    await user.click(
      screen.getByRole('button', { name: 'Reintentar' })
    );

    expect(await screen.findByRole('heading', {
      name: /Hola, Pipo/
    })).toBeTruthy();

    expect(api.getChildSession).toHaveBeenCalledTimes(2);
    expect(api.logoutChild).not.toHaveBeenCalled();
  });

  it.each(['initial', 'lessons'])(
    'returns to family after unauthenticated logout retry (%s)',
    async (source) => {
      const user = userEvent.setup();

      const forbidden = Object.assign(
        new Error('Forbidden'),
        { status: 403 }
      );

      if (source === 'initial') {
        api.getChildSession.mockRejectedValueOnce(forbidden);
      } else {
        api.getChildSession.mockResolvedValueOnce({
          profile: {
            id: 'profile-1',
            nickname: 'Pipo',
            mustChangePin: false
          }
        });

        api.getChildLearningMap.mockRejectedValueOnce(forbidden);
      }

      api.logoutChild
        .mockRejectedValueOnce(new Error('Network failure'))
        .mockRejectedValueOnce(unauthenticated());

      render(<ChildAccessPage onExit={vi.fn()} />);

      await screen.findByRole('alert');

      await user.click(
        screen.getByRole('button', { name: 'Reintentar' })
      );

      expect(await screen.findByLabelText(
        /C.digo familiar/
      )).toBeTruthy();

      expect(api.logoutChild).toHaveBeenCalledTimes(2);

      expect(api.getChildLearningMap).toHaveBeenCalledTimes(
        source === 'initial' ? 0 : 1
      );
    }
  );

  it('treats the first unauthenticated visit as a normal family form state', async () => {
    render(<ChildAccessPage onExit={vi.fn()} />);
    const familyCode = await screen.findByLabelText(/C.digo familiar/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(familyCode.getAttribute('aria-invalid')).toBe('false');
    expect(familyCode.getAttribute('aria-describedby')).toBeNull();
  });

  it('recovers from an initial forbidden session when logout succeeds on retry', async () => {
    const user = userEvent.setup();
    api.getChildSession.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {
      status: 403,
      code: 'SESSION_FORBIDDEN'
    }));
    api.logoutChild
      .mockRejectedValueOnce(new Error('logout unavailable'))
      .mockResolvedValueOnce({ message: 'SesiÃ³n cerrada' });

    render(<ChildAccessPage onExit={vi.fn()} />);

    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo cerrar');
    const retry = screen.getByRole('button', { name: 'Reintentar' });
    expect(screen.queryByText('Estamos comprobando tu sesiÃ³n')).toBeNull();

    await user.click(retry);

    expect(api.logoutChild).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText(/C.digo familiar/)).toBeTruthy();
  });

  it('allows repeated recovery when logout keeps failing during initial restoration', async () => {
    const user = userEvent.setup();
    api.getChildSession.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {
      status: 403,
      code: 'SESSION_FORBIDDEN'
    }));
    api.logoutChild
      .mockRejectedValueOnce(new Error('logout unavailable'))
      .mockRejectedValueOnce(new Error('logout unavailable again'))
      .mockResolvedValueOnce({ message: 'SesiÃ³n cerrada' });

    render(<ChildAccessPage onExit={vi.fn()} />);

    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    await user.click(retry);
    expect(api.logoutChild).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(screen.queryByLabelText(/C.digo familiar/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(api.logoutChild).toHaveBeenCalledTimes(3);
    expect(await screen.findByLabelText(/C.digo familiar/)).toBeTruthy();
  });

  it('keeps a valid restricted session and shows only the required PIN change', async () => {
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    api.getChildLearningMap.mockRejectedValueOnce(Object.assign(new Error('restricted'), {
      status: 403,
      code: 'PIN_CHANGE_REQUIRED'
    }));
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: true }
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Crea tu PIN personal' })).toBeTruthy();
    expect(screen.queryByText(/Elige una aventura/)).toBeNull();
    expect(api.logoutChild).not.toHaveBeenCalled();
  });

  it('retries logout instead of reloading lessons after a forbidden lesson request', async () => {
    const user = userEvent.setup();
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    api.getChildLearningMap.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {
      status: 403,
      code: 'OTHER_FORBIDDEN'
    }));
    api.logoutChild
      .mockRejectedValueOnce(new Error('logout unavailable'))
      .mockResolvedValueOnce({ message: 'SesiÃ³n cerrada' });

    render(<ChildAccessPage onExit={vi.fn()} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo cerrar/);
    expect(api.getChildLearningMap).toHaveBeenCalledOnce();
    expect(api.logoutChild).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(api.logoutChild).toHaveBeenCalledTimes(2);
    expect(api.getChildLearningMap).toHaveBeenCalledOnce();
    expect(await screen.findByLabelText(/C.digo familiar/)).toBeTruthy();
  });
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  api.getChildSession.mockRejectedValue(unauthenticated());
  api.getChildLearningMap.mockResolvedValue(learningMap());
  api.getChildAccessories.mockResolvedValue({ accessories: [] });
  api.getChildShop.mockResolvedValue({ gems: 0, accessories: [] });
  api.getLatestChildMissionAttempt.mockResolvedValue({ attempt: null });
  api.logoutChild.mockResolvedValue({ message: 'SesiÃ³n cerrada' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function reachConfirmedAccess() {
  const user = userEvent.setup();
  render(<ChildAccessPage onExit={vi.fn()} />);
  const familyCode = await screen.findByLabelText(/C.digo familiar/);
  await user.type(familyCode, 'AB23CD45');
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('button', { name: /Pipo/ }));
  const pin = screen.getByLabelText(/PIN de seis/);
  await user.type(pin, '654321');
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: /Acceso confirmado/ })).toBeTruthy();
  return user;
}

describe('restauración de sesión infantil', () => {
  it.each([
    { status: 401, code: 'SESSION_EXPIRED', target: /C.digo familiar/ },
    { status: 403, code: 'PIN_CHANGE_REQUIRED', target: /Nuevo PIN/ }
  ])('prioriza $status tardío de trofeos frente a un error de servicio', async ({ status, code, target }) => {
    const user = userEvent.setup();
    const profile = { id: 'perfil-1', nickname: 'Pipo', avatarId: 'zorro', mustChangePin: false };
    api.getChildSession.mockResolvedValueOnce({ profile })
      .mockResolvedValue({ profile: { ...profile, mustChangePin: true } });
    api.getChildLearningMap.mockResolvedValue(learningMap({ id: 1, title: 'Contacto seguro' }));
    let rejectSession;
    api.getChildAchievements.mockRejectedValue(Object.assign(new Error('service unavailable'), { status: 500 }));
    api.getChildProgress.mockImplementation(() => new Promise((_, reject) => { rejectSession = reject; }));

    render(<ChildAccessPage onExit={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver trofeos' }));
    await waitFor(() => expect(api.getChildProgress).toHaveBeenCalledOnce());
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    await act(async () => rejectSession(Object.assign(new Error(code), { status, code })));
    expect(await screen.findByLabelText(target)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Sala de Trofeos' })).toBeNull();
  });

  it.each([
    { endpoint: 'trofeos', status: 401, code: 'SESSION_EXPIRED', target: /C.digo familiar/ },
    { endpoint: 'saldo', status: 401, code: 'SESSION_EXPIRED', target: /C.digo familiar/ },
    { endpoint: 'saldo', status: 403, code: 'PIN_CHANGE_REQUIRED', target: /Nuevo PIN/ }
  ])('atiende $status de $endpoint y cancela la otra consulta pendiente', async ({ endpoint, status, code, target }) => {
    const user = userEvent.setup();
    const profile = { id: 'perfil-1', nickname: 'Pipo', avatarId: 'zorro', mustChangePin: false };
    api.getChildSession.mockResolvedValueOnce({ profile })
      .mockResolvedValue({ profile: { ...profile, mustChangePin: true } });
    api.getChildLearningMap.mockResolvedValue(learningMap({ id: 1, title: 'Contacto seguro' }));
    const [fails, pending] = endpoint === 'trofeos'
      ? [api.getChildAchievements, api.getChildProgress]
      : [api.getChildProgress, api.getChildAchievements];
    const onAbort = vi.fn();
    fails.mockRejectedValue(Object.assign(new Error(code), { status, code }));
    pending.mockImplementation(({ signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => {
        onAbort();
        reject(signal.reason);
      }, { once: true });
    }));

    render(<ChildAccessPage onExit={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Ver trofeos' }));
    expect(await screen.findByLabelText(target)).toBeTruthy();
    expect(pending).toHaveBeenCalledOnce();
    expect(onAbort).toHaveBeenCalledOnce();
    expect(screen.queryByRole('heading', { name: 'Sala de Trofeos' })).toBeNull();
  });

  it('mantiene el saldo y los desbloqueos de la misma lectura al recuperar un recibo histórico', async () => {
    api.getChildSession.mockResolvedValue({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    const map = learningMap(
      { id: 1, title: 'Contacto seguro' },
      { id: 2, title: 'Siguiente nivel', state: 'LOCKED' }
    );
    const updated = learningMap(
      { id: 1, title: 'Contacto seguro', state: 'COMPLETED' },
      { id: 2, title: 'Siguiente nivel', state: 'AVAILABLE' }
    );
    api.getChildLearningMap
      .mockResolvedValue({ ...updated, progress: { xp: 150, gems: 11, completedLevelIds: ['1'] } })
      .mockResolvedValueOnce({ ...map, progress: { xp: 100, gems: 7, completedLevelIds: [] } })
      .mockResolvedValueOnce({ ...map, progress: { xp: 100, gems: 7, completedLevelIds: [] } });
    api.getChildProgress.mockResolvedValue({
      progress: { xp: 150, gems: 11, completedLevelIds: ['1'] }
    });
    const attempt = {
      id: 'attempt-1', status: 'ACTIVE', revision: 0, shieldsRemaining: 2, lastFeedback: null,
      currentQuestion: { id: 'question-1', text: '¿Qué harías?', options: [{ id: 'a', text: 'Pedir ayuda' }] }
    };
    api.getLatestChildMissionAttempt.mockResolvedValueOnce({ attempt: null })
      .mockResolvedValueOnce({ attempt: { ...attempt, revision: 2, status: 'PASSED', currentQuestion: null } });
    api.startChildMission.mockResolvedValue({ attempt });
    api.submitChildMissionAnswer.mockRejectedValueOnce(new Error('network')).mockResolvedValue({
      attempt: { ...attempt, revision: 1, shieldsRemaining: 1 },
      correct: true,
      feedback: 'Tu respuesta quedó guardada.',
      progress: { xp: 50, gems: 20, completedLevelIds: [] }
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    expect(await screen.findByText('100 XP')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Empezar aventura' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Pedir ayuda' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar respuesta' }));
    expect(await screen.findByText('Tu respuesta quedó guardada.')).toBeTruthy();
    expect(screen.getByText('100 XP')).toBeTruthy();
    expect(screen.getByText('7 gemas')).toBeTruthy();
    expect(screen.queryByText('150 XP')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Continuar aventura' }));
    expect(await screen.findByRole('heading', { name: '¡Misión completada!' })).toBeTruthy();
    expect(await screen.findByText('150 XP')).toBeTruthy();
    expect(screen.getByText('11 gemas')).toBeTruthy();
    expect(screen.queryByText('20 gemas')).toBeNull();
    expect(api.getChildLearningMap).toHaveBeenCalledTimes(3);
    expect(api.getChildProgress).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Volver al módulo' })[0]);
    const unlocked = await screen.findByRole('button', { name: /Siguiente nivel.*Disponible/ });
    expect(unlocked.disabled).toBe(false);
  });

  it('permite cancelar el cambio de perfil y vuelve al código familiar al confirmarlo', async () => {
    const confirm = vi.spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const onExit = vi.fn();
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    api.getChildLearningMap.mockResolvedValueOnce(learningMap(
      { id: 1, title: 'Aventura del perfil', description: 'Lista.' }
    ));
    render(<ChildAccessPage onExit={onExit} />);
    await screen.findByRole('region', { name: 'Progreso del CiberHéroe' });

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar Perfil' }));
    expect(api.logoutChild).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Progreso del CiberHéroe' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar Perfil' }));
    const familyCode = await screen.findByLabelText('Código familiar');
    expect(familyCode.value).toBe('');
    expect(screen.queryByRole('region', { name: 'Progreso del CiberHéroe' })).toBeNull();
    expect(screen.queryByRole('heading', { name: /Hola, Pipo/ })).toBeNull();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(api.logoutChild).toHaveBeenCalledOnce();
    expect(onExit).not.toHaveBeenCalled();
  });

  it('permite reintentar el cambio de perfil si falla el cierre', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    api.logoutChild.mockRejectedValueOnce(new Error('network failure'));
    render(<ChildAccessPage onExit={vi.fn()} />);
    await screen.findByText(/Todavía no hay aventuras disponibles/);

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar Perfil' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo cerrar la sesión');
    expect(screen.queryByLabelText('Código familiar')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByLabelText('Código familiar')).toBeTruthy();
    expect(api.logoutChild).toHaveBeenCalledTimes(2);
  });

  it('entra directamente al espacio sin mostrar confirmación al restaurar una sesión válida', async () => {
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
    });
    const { getChildLearningMap } = await vi.importActual('../services/api.js');
    api.getChildLearningMap.mockImplementationOnce(getChildLearningMap);
    const fetchMap = vi.spyOn(globalThis, 'fetch').mockImplementation(async (path) => {
      if (path !== '/api/child/learning/modules') return new Response(null, { status: 404 });
      return Response.json({
        ...learningMap({ id: 'desconocidos', title: 'Aventura restaurada', state: 'COMPLETED' }),
        progress: { xp: 125, gems: 31, completedLevelIds: ['desconocidos'] }
      });
    });

    render(<ChildAccessPage onExit={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: /Hola, Pipo/ })).toBeTruthy();
    expect(await screen.findByText('125 XP')).toBeTruthy();
    expect(screen.getByText('31 Gemas')).toBeTruthy();
    expect(screen.getByLabelText('1 de 1 niveles completados')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Acceso confirmado/ })).toBeNull();
    await openMapLessonList();
    expect(screen.getByRole('heading', { name: 'Aventura restaurada' })).toBeTruthy();
    expect(api.getChildLearningMap).toHaveBeenCalledOnce();
    expect(fetchMap).toHaveBeenCalledExactlyOnceWith(
      '/api/child/learning/modules', expect.objectContaining({ credentials: 'include' })
    );
  });

  it('mantiene el cambio obligatorio al restaurar una sesión restringida', async () => {
    api.getChildSession.mockResolvedValueOnce({
      profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: true }
    });

    render(<ChildAccessPage onExit={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'Crea tu PIN personal' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Acceso confirmado/ })).toBeNull();
    expect(api.getChildLearningMap).not.toHaveBeenCalled();
  });
});

describe('acceso de CiberHéroe', () => {
  it('selecciona familia y perfil, aplica PIN obligatorio y valida el espacio antes de mostrarlo', async () => {
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.changeChildPin.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: true }
      })
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });
    api.getChildLearningMap.mockResolvedValue(learningMap(
      { id: 1, title: 'Contraseñas seguras', description: 'Protege tus cuentas.' }
    ));

    render(<ChildAccessPage onExit={vi.fn()} />);

    fireEvent.change(await screen.findByLabelText('Código familiar'), {
      target: { value: 'AB23CD45' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    fireEvent.click(await screen.findByRole('button', { name: /Pipo/ }));
    fireEvent.change(screen.getByLabelText('PIN de seis dígitos'), {
      target: { value: '123456' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    const newPinInput = await screen.findByLabelText('Nuevo PIN de seis dígitos');
    const confirmationPinInput = screen.getByLabelText('Repite tu nuevo PIN');
    expect(newPinInput.type).toBe('password');
    expect(confirmationPinInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar PIN nuevo' }));
    expect(newPinInput.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar confirmación del PIN' }));
    expect(confirmationPinInput.type).toBe('text');

    expect(api.loginChild).toHaveBeenCalledWith({
      profileId: 'profile-1',
      pin: '123456'
    });

    fireEvent.change(screen.getByLabelText('Nuevo PIN de seis dígitos'), {
      target: { value: '654321' }
    });
    fireEvent.change(screen.getByLabelText('Repite tu nuevo PIN'), {
      target: { value: '654321' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar PIN' }));

    const confirmationHeading = await screen.findByRole('heading', { name: '¡Acceso confirmado!' });
    expect(confirmationHeading).toBeTruthy();
    expect(document.activeElement).toBe(confirmationHeading);
    fireEvent.click(screen.getByRole('button', { name: 'Ver mis aventuras' }));
    await openMapLessonList();
    expect(screen.getByRole('heading', { name: 'Contraseñas seguras' })).toBeTruthy();
    expect(api.changeChildPin).toHaveBeenCalledWith({
      newPin: '654321',
      confirmationPin: '654321'
    });
    expect(api.getChildLearningMap).toHaveBeenCalledOnce();
  });

  it('no muestra el espacio infantil si falla la comprobación de sesión', async () => {
    api.getChildSession.mockRejectedValueOnce(Object.assign(
      new Error('INTERNAL_SERVER_ERROR'),
      { code: 'INTERNAL_SERVER_ERROR', status: 500 }
    ));

    render(<ChildAccessPage onExit={vi.fn()} />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'No pudimos comprobar tu sesión. Reintenta en un momento.'
    );
    expect(screen.queryByText('Contraseñas seguras')).toBeNull();
  });

  it('permite reintentar el cierre desde la selección familiar', async () => {
    const onExit = vi.fn();
    render(<ChildAccessPage onExit={onExit} />);

    fireEvent.click(await screen.findByRole('button', { name: '← Volver a los roles' }));

    await waitFor(() => expect(onExit).toHaveBeenCalledOnce());
  });

  it('abre Mi héroe desde el espacio infantil y consulta la personalización', async () => {
    const onExit = vi.fn();
    api.getChildSession.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false
      }
    });
    api.getChildLearningMap.mockResolvedValueOnce(learningMap());
    api.getChildProfile.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        scale: 1,
        equippedAccessoryId: null
      }
    });

    render(<ChildAccessPage onExit={onExit} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mi Héroe/i }));

    expect(await screen.findByRole('heading', { name: /Vestidor.*Personalización/ })).toBeTruthy();
    expect(api.getChildProfile).toHaveBeenCalledOnce();
    fireEvent.click(within(screen.getByRole('complementary'))
      .getByRole('button', { name: 'Cerrar sesión' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('mantiene la personalización fuera de Inicio y Mapa después de guardar Mi Héroe', async () => {
    api.getChildSession.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false,
        scale: 1,
        equippedAccessoryId: null
      }
    });
    api.getChildLearningMap.mockResolvedValue(learningMap());
    api.getChildProfile.mockResolvedValue({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        scale: 1,
        equippedAccessoryId: null
      }
    });
    api.getChildAccessories.mockResolvedValue({
      accessories: [{
        id: 'hoja',
        name: 'Hoja',
        compatibleAvatarIds: ['zorro']
      }]
    });
    api.updateChildProfilePersonalization.mockResolvedValue({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        scale: 1.2,
        equippedAccessoryId: 'hoja'
      }
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mi Héroe/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hoja' }));
    fireEvent.click(screen.getByRole('radio', { name: /1\.2× Grande/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('¡Tu héroe quedó guardado!');

    fireEvent.click(screen.getByRole('link', { name: 'CiberHéroes, inicio' }));
    expect(await screen.findByRole('button', { name: '2. Mapa' })).toBeTruthy();
    expect(screen.queryByText('Escala 1.2× · Hoja')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '2. Mapa' }));
    await screen.findByRole('heading', { level: 1, name: 'Mapa de aventuras' });
    expect(screen.queryByText('Escala 1.2× · Hoja')).toBeNull();
  });

  it('vuelve al mapa desde Mi Héroe, refresca el saldo y permite abrir Trofeos desde Mi Héroe', async () => {
    api.getChildSession.mockResolvedValueOnce({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false
      }
    });
    api.getChildLearningMap
      .mockResolvedValueOnce({
        ...learningMap({ id: 'nivel-1', title: 'Nivel de prueba' }),
        progress: { xp: 0, gems: 20, completedLevelIds: [] }
      })
      .mockResolvedValueOnce({
        ...learningMap({ id: 'nivel-1', title: 'Nivel de prueba' }),
        progress: { xp: 10, gems: 5, completedLevelIds: [] }
      });
    api.getChildProfile.mockResolvedValue({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'zorro',
        scale: 1,
        equippedAccessoryId: null
      }
    });
    api.getChildAccessories.mockResolvedValue({ accessories: [] });

    render(<ChildAccessPage onExit={vi.fn()} />);
    await screen.findByRole('button', { name: '2. Mapa' });
    fireEvent.click(screen.getByRole('button', { name: '2. Mapa' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mapa de aventuras' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '3. Mi Héroe' }));
    expect(await screen.findByRole('heading', { name: /Vestidor.*Personalización/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2. Mapa' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Mapa de aventuras' })).toBeTruthy();
    expect(api.getChildLearningMap).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '1. Inicio' }));
    expect(await screen.findByText('5 Gemas')).toBeTruthy();

    api.getChildAchievements.mockResolvedValue({ achievements: [], revision: 'revision-1' });
    api.getChildProgress.mockResolvedValue({
      progress: { xp: 10, gems: 5, completedLevelIds: [] },
      revision: 'revision-1'
    });
    fireEvent.click(screen.getByRole('button', { name: '3. Mi Héroe' }));
    await screen.findByRole('heading', { name: /Vestidor.*Personalización/ });
    fireEvent.click(screen.getByRole('button', { name: '5. Sala de Trofeos' }));
    expect(await screen.findByRole('heading', { name: 'Sala de Trofeos' })).toBeTruthy();
    expect(await screen.findByText('Todavía no hay trofeos disponibles.')).toBeTruthy();
  });
});

describe('búsqueda y selección familiar', () => {
  const luna = { id: 'profile-1', nickname: 'Luna', avatarId: 'zorro' };
  const sol = { id: 'profile-2', nickname: 'Sol', avatarId: 'https://example.test/unsafe.png' };

  async function submitCode(value) {
    const input = await screen.findByLabelText('Código familiar');
    fireEvent.change(input, { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    return input;
  }

  it.each(['  ', 'ABC-1234', 'ABC123', 'AB13CD45'])('rechaza el código inválido %s sin consultar la API', async (code) => {
    render(<ChildAccessPage onExit={vi.fn()} />);
    const input = await submitCode(code);
    expect((await screen.findByRole('alert')).textContent).toContain('ocho caracteres');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('child-family-code-error');
    expect(api.selectChildFamily).not.toHaveBeenCalled();
  });

  it('vuelve al código familiar cuando vence la selección durante la verificación del PIN', async () => {
    api.selectChildFamily.mockResolvedValue({ profiles: [luna] });
    api.loginChild.mockRejectedValue(Object.assign(new Error('INVALID_CREDENTIALS'), {
      code: 'INVALID_CREDENTIALS',
      status: 401,
      resetSelection: true
    }));
    render(<ChildAccessPage onExit={vi.fn()} />);

    await submitCode('AB23CD45');
    fireEvent.click(await screen.findByRole('button', { name: /Luna/ }));
    fireEvent.change(screen.getByLabelText('PIN de seis dígitos'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    expect((await screen.findByRole('alert')).textContent).toContain('La selección venció');
    expect(screen.getByLabelText('Código familiar').value).toBe('');
    expect(screen.queryByLabelText('PIN de seis dígitos')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Acceso confirmado/ })).toBeNull();
  });

  it('normaliza el código, indica la carga y muestra solo avatares locales', async () => {
    let resolveLookup;
    api.selectChildFamily.mockImplementation(() => new Promise((resolve) => { resolveLookup = resolve; }));
    render(<ChildAccessPage onExit={vi.fn()} />);

    const input = await submitCode(' ab23cd45 ');
    const loading = screen.getByRole('button', { name: 'Buscando…' });
    expect(input.disabled).toBe(true);
    expect(loading.disabled).toBe(true);
    expect(loading.closest('form').getAttribute('aria-busy')).toBe('true');
    expect(api.selectChildFamily).toHaveBeenCalledExactlyOnceWith({ familyCode: 'AB23CD45' });

    resolveLookup({ profiles: [luna, sol] });
    const first = await screen.findByRole('button', { name: /Luna/ });
    const second = screen.getByRole('button', { name: /Sol/ });
    expect(first.querySelector('img').getAttribute('src')).toBe('/assets/avatars/zorro.png');
    expect(second.querySelector('img')).toBeNull();
    expect(api.loginChild).not.toHaveBeenCalled();
    expect(api.getChildLearningMap).not.toHaveBeenCalled();
  });

  it('muestra la lista vacía y limpia el código al buscar otra familia', async () => {
    api.selectChildFamily.mockResolvedValue({ profiles: [] });
    render(<ChildAccessPage onExit={vi.fn()} />);
    await submitCode('AB23CD45');

    expect((await screen.findByRole('status')).textContent).toContain('no hay perfiles activos');
    expect(screen.queryByRole('group', { name: 'Perfiles infantiles' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cambiar código/ }));
    expect(screen.getByLabelText('Código familiar').value).toBe('');
  });

  it.each([
    [404, 'FAMILY_NOT_FOUND', undefined, 'No encontramos esa familia'],
    [429, 'TOO_MANY_REQUESTS', 91, '2 min.'],
    [503, 'AUTH_SERVICE_UNAVAILABLE', undefined, 'No pudimos comprobar ese código'],
    [undefined, undefined, undefined, 'No pudimos comprobar ese código']
  ])('permite reintentar tras un error de búsqueda (%s)', async (status, code, retryAfter, message) => {
    api.selectChildFamily
      .mockRejectedValueOnce(Object.assign(new Error('detalle privado simulado'), { status, code, retryAfter }))
      .mockResolvedValueOnce({ profiles: [luna] });
    render(<ChildAccessPage onExit={vi.fn()} />);
    const input = await submitCode('AB23CD45');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(message);
    expect(alert.textContent).not.toContain('detalle privado simulado');
    expect(input.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('button', { name: /Luna/ })).toBeTruthy();
    expect(api.selectChildFamily).toHaveBeenCalledTimes(2);
  });

  it('descarta el PIN y la selección anterior al cambiar de perfil', async () => {
    api.selectChildFamily.mockResolvedValue({ profiles: [luna, sol] });
    api.loginChild.mockRejectedValue(Object.assign(new Error('PIN incorrecto'), {
      code: 'INVALID_CREDENTIALS', status: 401
    }));
    render(<ChildAccessPage onExit={vi.fn()} />);
    await submitCode('AB23CD45');

    fireEvent.click(await screen.findByRole('button', { name: /Luna/ }));
    fireEvent.change(screen.getByLabelText('PIN de seis dígitos'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Elegir otro perfil/ }));
    fireEvent.click(screen.getByRole('button', { name: /Sol/ }));
    const pinField = screen.getByLabelText('PIN de seis dígitos');
    expect(pinField.value).toBe('');
    expect(api.loginChild).not.toHaveBeenCalled();

    fireEvent.change(pinField, { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));
    expect((await screen.findByRole('alert')).textContent).toContain('El PIN no es correcto');
    expect(api.loginChild).toHaveBeenCalledExactlyOnceWith({ profileId: sol.id, pin: '654321' });
    expect(api.getChildLearningMap).not.toHaveBeenCalled();
  });
});

describe('verificación final de CIB-22', () => {
  it('confirma el acceso con un PIN definitivo sin mostrar el cambio obligatorio', async () => {
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });
    api.getChildLearningMap.mockResolvedValue({
      ...learningMap({ id: 1, title: 'Aventura segura' }),
      progress: { xp: 50, gems: 9, completedLevelIds: ['desconocidos'] }
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Código familiar'), {
      target: { value: 'AB23CD45' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pipo/ }));
    const pin = screen.getByLabelText('PIN de seis dígitos');
    expect(document.activeElement).toBe(pin);
    const user = userEvent.setup();
    await user.click(pin);
    await user.paste('654321');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    expect(await screen.findByRole('heading', { name: '¡Acceso confirmado!' })).toBeTruthy();
    expect(screen.queryByText('Crea tu PIN personal')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver mis aventuras' }));
    expect(await screen.findByText('50 XP')).toBeTruthy();
    expect(screen.getByText('9 Gemas')).toBeTruthy();
    await openMapLessonList();
    expect(screen.getByRole('heading', { name: 'Aventura segura' })).toBeTruthy();
    expect(api.loginChild).toHaveBeenCalledWith({ profileId: 'profile-1', pin: '654321' });
  });

  it('confirma el PIN aunque falle la carga de lecciones', async () => {
    const user = userEvent.setup();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });
    api.getChildLearningMap.mockRejectedValue(new Error('LEARNING_SERVICE_UNAVAILABLE'));

    render(<ChildAccessPage onExit={vi.fn()} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));
    const pin = screen.getByLabelText('PIN de seis dígitos');
    await user.type(pin, '654321');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: '¡Acceso confirmado!' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marca el PIN incorrecto de forma accesible y permite reintentarlo', async () => {
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockRejectedValue(Object.assign(new Error('private detail'), {
      status: 401,
      code: 'INVALID_CREDENTIALS'
    }));

    render(<ChildAccessPage onExit={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Código familiar'), {
      target: { value: 'AB23CD45' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pipo/ }));
    const pin = screen.getByLabelText('PIN de seis dígitos');
    fireEvent.change(pin, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('El PIN no es correcto');
    expect(alert.textContent).not.toContain('private detail');
    expect(pin.getAttribute('aria-invalid')).toBe('true');
    expect(pin.getAttribute('aria-describedby')).toBe('child-pin-error');
    expect(document.activeElement).toBe(pin);
  });

  it('muestra una recuperación genérica ante un error de red', async () => {
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockRejectedValue(new TypeError('Failed to fetch'));

    render(<ChildAccessPage onExit={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Código familiar'), {
      target: { value: 'AB23CD45' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: /Pipo/ }));
    fireEvent.change(screen.getByLabelText('PIN de seis dígitos'), {
      target: { value: '123456' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar a mi aventura' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'No pudimos comprobar tu acceso. Reintenta en un momento.'
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  });

  it('permite completar el acceso usando el teclado', async () => {
    const user = userEvent.setup();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });

    render(<ChildAccessPage onExit={vi.fn()} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));

    const pin = screen.getByLabelText('PIN de seis dígitos');
    await user.type(pin, '654321');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: '¡Acceso confirmado!' })).toBeTruthy();
    expect(api.loginChild).toHaveBeenCalledWith({ profileId: 'profile-1', pin: '654321' });
  });

  it('filtra caracteres inválidos del PIN', async () => {
    const user = userEvent.setup();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));

    const pin = screen.getByLabelText('PIN de seis dígitos');
    await user.type(pin, '12a-34!56');

    expect(pin.value).toBe('123456');
    expect(api.loginChild).not.toHaveBeenCalled();
  });

  it('permite mostrar u ocultar el PIN temporal mientras se escribe', async () => {
    const user = userEvent.setup();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });

    render(<ChildAccessPage onExit={vi.fn()} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));

    const pin = screen.getByLabelText('PIN de seis dígitos');
    const toggle = screen.getByRole('button', { name: 'Mostrar PIN temporal' });

    expect(pin.type).toBe('password');
    await user.type(pin, '135790');
    await user.click(toggle);

    expect(pin.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Ocultar PIN temporal' })
      .getAttribute('aria-pressed')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Ocultar PIN temporal' }));
    expect(pin.type).toBe('password');
  });

  it('permite reintentar con éxito después de un PIN incorrecto', async () => {
    const user = userEvent.setup();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild
      .mockRejectedValueOnce(Object.assign(new Error('private detail'), {
        status: 401,
        code: 'INVALID_CREDENTIALS'
      }))
      .mockResolvedValueOnce({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });

    const onExit = vi.fn();
    render(<ChildAccessPage onExit={onExit} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));

    const pin = screen.getByLabelText('PIN de seis dígitos');
    await user.type(pin, '000000');
    await user.keyboard('{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('El PIN no es correcto');

    await user.clear(pin);
    await user.type(pin, '654321');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: '¡Acceso confirmado!' })).toBeTruthy();
    expect(api.loginChild).toHaveBeenCalledTimes(2);
  });

  it('permite cerrar sesión desde la confirmación final', async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();
    api.selectChildFamily.mockResolvedValue({
      profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }]
    });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({
        profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false }
      });

    render(<ChildAccessPage onExit={onExit} />);
    const familyCode = await screen.findByLabelText('Código familiar');
    await user.type(familyCode, 'AB23CD45');
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('button', { name: /Pipo/ }));
    const pin = screen.getByLabelText('PIN de seis dígitos');
    await user.type(pin, '654321');
    await user.keyboard('{Enter}');

    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'Tu sesi'],
    [403, 'Ingresa nuevamente el código familiar']
  ])('regresa al acceso cuando lecciones responde %s', async (status, expected) => {
    api.selectChildFamily.mockResolvedValue({ profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }] });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({ profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false } });
    api.getChildLearningMap.mockRejectedValueOnce(Object.assign(new Error('lesson error'), {
      status,
      code: status === 401 ? 'SESSION_EXPIRED' : 'FAMILY_SELECTION_REQUIRED'
    }));

    const user = await reachConfirmedAccess();
    await user.click(screen.getByRole('button', { name: /Ver mis aventuras/ }));
    expect(await screen.findByLabelText(/C.digo familiar/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain(expected);
  });

  it.each([
    [500, new Error('server failure')],
    [undefined, new Error('network failure')]
  ])('muestra error recuperable para fallos de lecciones (%s)', async (status, failure) => {
    api.selectChildFamily.mockResolvedValue({ profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }] });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({ profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false } });
    api.getChildLearningMap
      .mockRejectedValueOnce(Object.assign(failure, status ? { status } : {}))
      .mockResolvedValueOnce(learningMap({ id: 2, title: 'Aventura recuperada' }));

    const user = await reachConfirmedAccess();
    await user.click(screen.getByRole('button', { name: /Ver mis aventuras/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('No pudimos cargar tus aventuras');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await openMapLessonList();
    expect(screen.getByRole('heading', { name: 'Aventura recuperada' })).toBeTruthy();
    expect(api.getChildLearningMap).toHaveBeenCalledTimes(2);
    expect(api.logoutChild).not.toHaveBeenCalled();
  });

  it('muestra carga y diferencia una lista vacía de un error', async () => {
    api.selectChildFamily.mockResolvedValue({ profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'zorro' }] });
    api.loginChild.mockResolvedValue({});
    api.getChildSession
      .mockRejectedValueOnce(unauthenticated())
      .mockResolvedValueOnce({ profile: { id: 'profile-1', nickname: 'Pipo', mustChangePin: false } });
    let resolveLessons;
    api.getChildLearningMap.mockImplementationOnce(() => new Promise((resolve) => { resolveLessons = resolve; }));

    const user = await reachConfirmedAccess();
    await user.click(screen.getByRole('button', { name: /Ver mis aventuras/ }));
    expect(screen.getByRole('status').textContent).toContain('Cargando tus aventuras');
    resolveLessons(learningMap());
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Todavía no hay aventuras');
    });
  });
});
