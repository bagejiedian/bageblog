(function () {
  const storageKey = 'bage-theme';
  const accentKey = 'bage-accent';
  const ACCENTS = ['teal', 'blue', 'violet', 'orange', 'rose'];
  const root = document.documentElement;

  let saved = null;
  let savedAccent = null;
  try {
    saved = localStorage.getItem(storageKey);
    savedAccent = localStorage.getItem(accentKey);
  } catch (_) {}

  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  let dark = saved ? saved === 'dark' : prefersDark;
  let accent = ACCENTS.includes(savedAccent) ? savedAccent : 'teal';

  function applyAccent() {
    root.setAttribute('data-accent', accent);
    document.querySelectorAll('[data-accent-choice]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-accent-choice') === accent));
    });
  }

  function render() {
    root.classList.toggle('dark', dark);
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(dark));
    });
    applyAccent();
  }

  function bind() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.addEventListener('click', () => {
        dark = !dark;
        try { localStorage.setItem(storageKey, dark ? 'dark' : 'light'); } catch (_) {}
        render();
      });
    });

    const panel = document.querySelector('[data-accent-panel]');
    document.querySelectorAll('[data-accent-toggle]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (panel) panel.classList.toggle('hidden');
      });
    });
    document.querySelectorAll('[data-accent-choice]').forEach((button) => {
      button.addEventListener('click', () => {
        accent = button.getAttribute('data-accent-choice');
        try { localStorage.setItem(accentKey, accent); } catch (_) {}
        applyAccent();
        if (panel) panel.classList.add('hidden');
      });
    });
    document.addEventListener('click', () => {
      if (panel) panel.classList.add('hidden');
    });

    render();
  }

  // apply the saved accent immediately to avoid a color flash
  applyAccent();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
