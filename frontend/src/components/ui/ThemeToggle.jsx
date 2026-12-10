import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

const getInitialPreference = () => {
  const saved = localStorage.getItem('iqas_theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export default function ThemeToggle({ embedded = false }) {
  const [preference, setPreference] = useState(getInitialPreference);

  useEffect(() => {
    document.documentElement.dataset.theme = preference;
    document.documentElement.style.colorScheme = preference;
    localStorage.setItem('iqas_theme', preference);
  }, [preference]);

  const nextPreference = preference === 'dark' ? 'light' : 'dark';
  const Icon = preference === 'dark' ? Moon : Sun;

  return (
    <button
      type="button"
      className={`theme-toggle${embedded ? ' theme-toggle-embedded' : ''}`}
      aria-label={`Switch to ${nextPreference} mode`}
      title={`Switch to ${nextPreference} mode`}
      onClick={() => setPreference(nextPreference)}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}
