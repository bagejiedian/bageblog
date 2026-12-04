// Shared presets for the /blog page so the admin form and the public render stay in sync.

const CARD_COLORS = [
  { key: 'amber',   from: 'from-amber-400',   to: 'to-orange-500',  label_zh: '橙黄', label_en: 'Amber'  },
  { key: 'blue',    from: 'from-blue-500',    to: 'to-indigo-600',  label_zh: '蓝色', label_en: 'Blue'   },
  { key: 'emerald', from: 'from-emerald-500', to: 'to-teal-600',    label_zh: '绿色', label_en: 'Green'  },
  { key: 'slate',   from: 'from-slate-700',   to: 'to-ink',         label_zh: '深灰', label_en: 'Slate'  },
  { key: 'rose',    from: 'from-rose-500',    to: 'to-pink-600',    label_zh: '玫红', label_en: 'Rose'   },
  { key: 'violet',  from: 'from-violet-500',  to: 'to-purple-600',  label_zh: '紫色', label_en: 'Violet' },
  { key: 'cyan',    from: 'from-cyan-500',    to: 'to-sky-600',     label_zh: '青色', label_en: 'Cyan'   },
  { key: 'orange',  from: 'from-orange-500',  to: 'to-red-500',     label_zh: '橘红', label_en: 'Orange' }
];

const DEFAULT_COLOR = 'slate';

function getCardColor(key) {
  return CARD_COLORS.find((c) => c.key === key) || CARD_COLORS.find((c) => c.key === DEFAULT_COLOR);
}

// full Tailwind gradient classes for rendering a card background
function cardColorClass(key) {
  const c = getCardColor(key);
  return `bg-gradient-to-br ${c.from} ${c.to}`;
}

module.exports = { CARD_COLORS, DEFAULT_COLOR, getCardColor, cardColorClass };
