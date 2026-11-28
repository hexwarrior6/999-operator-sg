import type { ReactNode } from 'react';
import type { UnitType } from '../game/types';

export const facilityNames: Record<UnitType, string> = {
  police: 'Police station',
  fire: 'Fire station',
  ambulance: 'Hospital',
};

const vehicle: Record<UnitType, ReactNode> = {
  police: <>
    <path className="model-shadow" d="M1 20 8 16l22 1 1 4-8 4H7Z" />
    <path className="model-side" d="M3 14 9 11l20 2 1 4-4 3H3Z" />
    <path className="model-face" d="M3 14h4l4-5h10l4 4 4 1v4H3Z" />
    <path className="model-top" d="m11 9 4-2h8l3 4-1 2-4-4Z" />
    <path className="model-glass" d="m9 13 3-3h3v3Zm8-3h3l3 3h-6Z" />
    <path fill="#dceeff" d="M4 15h3v1.5H4zm22 0h3v1.5h-3z" />
    <path fill="#ecf8ff" d="M13 6h3v2h-3z" /><path fill="#438dff" d="M16 6h4v2h-4z" />
    <path className="model-trim" d="M10 16h12" />
    <circle className="model-wheel" cx="8" cy="19" r="2.6" /><circle className="model-wheel" cx="24" cy="19" r="2.6" />
  </>,
  fire: <>
    <path className="model-shadow" d="M1 21 6 17l23 1 2 3-7 4H7Z" />
    <path className="model-side" d="M3 11 8 7h15v4h5l2 4v5H3Z" />
    <path className="model-top" d="M3 11 8 7h15l-5 4Zm15 1 5-1h5l-4 2Z" />
    <path className="model-face" d="M3 11h15v2h6l3 3v4H3Z" />
    <path className="model-glass" d="M19 14h4l2 2h-6Z" />
    <path fill="#f9dfd5" d="M5 13h10v4H5Z" />
    <path stroke="#a04d4b" strokeWidth=".9" d="M6 14.2h8m-8 1.4h8" />
    <path className="model-trim" d="M6 7h14M8 6v2m4-2v2m4-2v2m4-2v2" />
    <path fill="#fff3df" d="M26 17h3v1.4h-3z" />
    <circle className="model-wheel" cx="8" cy="20" r="2.6" /><circle className="model-wheel" cx="23" cy="20" r="2.6" />
  </>,
  ambulance: <>
    <path className="model-shadow" d="M1 21 6 17l23 1 2 3-7 4H7Z" />
    <path className="model-side" d="M3 9 8 6h15v6l5 1 2 4v3H3Z" />
    <path className="model-top" d="m3 9 5-3h15l-5 3Z" />
    <path fill="#f0fcf6" d="M3 9h15v4h6l3 3v4H3Z" />
    <path className="model-glass" d="M19 14.5h4l2 2h-6Z" />
    <path className="model-face" d="M3 17h14v1.6H3zm6-7h2v5.5H9zM7.3 11.8h5.4v1.9H7.3z" />
    <path className="model-face" d="M11 5h6v1.8h-6Z" />
    <circle className="model-wheel" cx="8" cy="20" r="2.6" /><circle className="model-wheel" cx="23" cy="20" r="2.6" />
  </>,
};

const facility: Record<UnitType, ReactNode> = {
  police: <>
    <path className="model-shadow" d="m2 21 13-6 15 4v4l-11 3-17-3Z" />
    <path className="model-side" d="M22 10 28 7v13l-6 3Z" />
    <path className="model-face" d="M4 10h18v13H4Z" />
    <path className="model-top" d="m2 11 10-7 9-3 8 6-6 4H2Z" />
    <path className="model-face" d="m2 11 10-7 11 7Z" />
    <path className="model-glass" d="M7 15h3v4H7zm10 0h3v4h-3zm-5 4h3v4h-3z" />
    <path fill="#f2f8ff" d="m13.5 10 3 1v2c0 1.4-1.2 2.5-3 3.4-1.8-.9-3-2-3-3.4v-2Z" />
    <path className="model-side" d="m13.5 11.1 1.5.5v1.2c0 .8-.6 1.5-1.5 2-.9-.5-1.5-1.2-1.5-2v-1.2Z" />
  </>,
  fire: <>
    <path className="model-shadow" d="m2 21 13-5 15 3v4l-11 3-17-3Z" />
    <path className="model-side" d="m23 9 6-3v14l-6 3Z" />
    <path className="model-face" d="M4 9h19v14H4Z" />
    <path className="model-top" d="m3 9 6-4h20l-6 4Z" />
    <path fill="#fff1e5" d="M7 10h13v2H7z" />
    <path className="model-glass" d="M7 14h6v9H7zm8 0h5v9h-5z" />
    <path stroke="#fca8a2" strokeWidth=".85" d="M8 16h4m-4 2h4m-4 2h4m4-4h3m-3 2h3m-3 2h3" />
  </>,
  ambulance: <>
    <path className="model-shadow" d="m1 21 13-5 17 3v4l-11 3-19-3Z" />
    <path className="model-side" d="m16 6 5-3 1 8 7 2v7l-6 3H3l6-4Z" />
    <path fill="#dff8ec" d="M3 14h5V6h10v8h5v9H3Z" />
    <path className="model-top" d="m8 6 5-3h8l-3 3Zm10 8 4-3h7l-6 3Z" />
    <path className="model-face" d="M12 8h2v6h-2zm-2 2h6v2h-6z" />
    <path className="model-glass" d="M5 17h3v3H5zm7 1h3v5h-3zm6-1h3v3h-3z" />
  </>,
};

export function ServiceIcon({ type, variant = 'vehicle' }: { type: UnitType; variant?: 'vehicle' | 'facility' }) {
  return (
    <svg className="service-icon" viewBox="0 0 32 28" aria-hidden="true" focusable="false">
      {variant === 'vehicle' ? vehicle[type] : facility[type]}
    </svg>
  );
}
