import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({ leadingIcon: LeadingIcon, style, ...props }) {
  const [visible, setVisible] = useState(false);
  const ToggleIcon = visible ? EyeOff : Eye;

  return (
    <div style={{ position: 'relative' }}>
      {LeadingIcon && (
        <LeadingIcon
          size={16}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
            pointerEvents: 'none',
          }}
        />
      )}
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        style={{
          ...style,
          paddingLeft: LeadingIcon ? 36 : style?.paddingLeft,
          paddingRight: 44,
        }}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible(current => !current)}
        style={{
          position: 'absolute',
          right: 8,
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'grid',
          placeItems: 'center',
          width: 32,
          height: 32,
          padding: 0,
          border: 0,
          borderRadius: 6,
          background: 'transparent',
          color: 'var(--text-muted)',
          cursor: 'pointer',
        }}
      >
        <ToggleIcon size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
