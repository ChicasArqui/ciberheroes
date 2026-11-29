import { useState } from 'react';
import { Check, Copy, ShieldCheck } from 'lucide-react';
import './FamilyCodeDisplay.css';

export default function FamilyCodeDisplay({
    familyCode,
    title = 'El código de tu equipo',
    description = 'Compártelo únicamente con tu familia para que los CiberHéroes encuentren su perfil.',
}) {
    const [copyStatus, setCopyStatus] = useState('');
    const copied = copyStatus === 'Código familiar copiado.';

    async function copyFamilyCode() {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(familyCode);
            } else {
                const temporaryInput = document.createElement('textarea');
                temporaryInput.value = familyCode;
                temporaryInput.setAttribute('readonly', '');
                temporaryInput.style.position = 'fixed';
                temporaryInput.style.opacity = '0';
                temporaryInput.style.pointerEvents = 'none';
                document.body.appendChild(temporaryInput);
                temporaryInput.select();
                temporaryInput.setSelectionRange(0, temporaryInput.value.length);
                const copied = document.execCommand('copy');
                document.body.removeChild(temporaryInput);
                if (!copied) throw new Error('No se pudo copiar');
            }
            setCopyStatus('Código familiar copiado.');
        } catch {
            setCopyStatus(
                'No se pudo copiar. Selecciona el código y cópialo manualmente.'
            );
        }
    }

    return (
        <section className="family-code-display" aria-labelledby="family-code-title">
            <div className="family-code-icon"><ShieldCheck size={30} /></div>
            <div className="family-code-copy">
                <div className="family-code-title-row">
                    <h2 id="family-code-title">{title}</h2>
                    <span className="family-code-active">ACTIVO</span>
                </div>
                <p className="family-code-description">{description}</p>\n                <p className="family-code-privacy">Este código es privado.</p>
            </div>
            <strong className="family-code-value">{familyCode}</strong>
            <button
                className="family-code-copy-button"
                type="button"
                onClick={copyFamilyCode}
                aria-label="Copiar código familiar"
            >
                {copied ? <Check size={18} /> : <Copy size={18} />}
                <span>{copied ? 'Copiado' : 'Copiar código'}</span>
            </button>
            {copyStatus && <p className="family-code-copy-status" role="status">{copyStatus}</p>}
        </section>
    );
}
