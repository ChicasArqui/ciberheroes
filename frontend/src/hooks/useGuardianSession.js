import { useEffect, useState } from 'react';
import { getGuardianFamily } from '../services/api.js';

export default function useGuardianSession({ checkExistingSession = true } = {}) {
    const [familyCode, setFamilyCode] = useState('');
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [isCheckingSession, setIsCheckingSession] = useState(checkExistingSession);
    const [sessionError, setSessionError] = useState('');

    useEffect(() => {
        if (!checkExistingSession) {
            setIsCheckingSession(false);
            return undefined;
        }

        let active = true;
        setIsCheckingSession(true);
        getGuardianFamily()
            .then((family) => {
                if (!active) return;
                setFamilyCode(family.familyCode);
                setIsAuthenticated(true);
            })
            .catch((error) => {
                if (active && error.status !== 401) {
                    setSessionError('No pudimos comprobar tu sesión. Inténtalo más tarde.');
                }
            })
            .finally(() => {
                if (active) setIsCheckingSession(false);
            });
        return () => { active = false; };
    }, [checkExistingSession]);

    return {
        familyCode, setFamilyCode, isAuthenticated, setIsAuthenticated,
        isCheckingSession, sessionError
    };
}
