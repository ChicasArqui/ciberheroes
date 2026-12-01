import { ShieldCheck } from 'lucide-react';

export default function Brand({ onHome }) {
  return (
    <a
      className="brand"
      href="#inicio"
      aria-label="CiberHéroes, inicio"
      onClick={onHome ? (event) => {
        event.preventDefault();
        onHome();
      } : undefined}
    >
      <span className="brand-mark" aria-hidden="true"><ShieldCheck size={25} strokeWidth={2.5} /></span>
      <span>Ciber<span>Héroes</span><i>.</i></span>
    </a>
  );
}
