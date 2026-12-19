/** @type {import('tailwindcss').Config} */
// 黏土風設計規範（docs：claude/pawink-clay-design-spec.md）
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: { blue: '#2563eb', green: '#10b981', orange: '#f59e0b' },
        paw: {
          gold: '#F6B55F', 'gold-light': '#FFC575', 'gold-dark': '#EFA749', caramel: '#814819',
          milk: '#FFE6BB', blush: '#F4A18F', 'blush-soft': '#FCE1D9',
          bg: '#FFF5E6', surface: '#FFFDF8', soft: '#F8ECDC', ink: '#42291C', muted: '#73533E',
          line: '#E8D4BC', outline: '#946B4B',
        },
      },
      fontFamily: {
        sans: ['var(--font-nunito)', 'var(--font-noto-tc)', '-apple-system', 'BlinkMacSystemFont', '"PingFang TC"', '"Microsoft JhengHei"', 'sans-serif'],
      },
      boxShadow: {
        // 左上光源 暖褐色陰影：上緣高光＋下緣暗部＋底部厚度＋外部柔影
        'clay-gold': 'inset 2px 3px 5px rgb(255 255 255 / 55%), inset -2px -5px 8px rgb(178 94 24 / 22%), 0 4px 0 #D48E3D, 0 9px 16px rgb(112 68 30 / 18%)',
        'clay-soft': 'inset 2px 3px 5px rgb(255 255 255 / 90%), inset -2px -4px 6px rgb(172 116 59 / 10%), 0 3px 0 #E8D4BC, 0 6px 12px rgb(112 68 30 / 12%)',
        'clay-card': 'inset 2px 3px 6px rgb(255 255 255 / 85%), inset -2px -5px 10px rgb(172 116 59 / 8%), 0 4px 0 #EBDAC5, 0 10px 24px rgb(94 60 29 / 14%)',
        'clay-panel': 'inset 2px 3px 8px rgb(255 255 255 / 90%), inset -3px -6px 12px rgb(172 116 59 / 8%), 0 5px 0 #E8D4BC, 0 18px 42px rgb(83 49 23 / 18%)',
        'clay-input': 'inset 0 3px 6px rgb(106 65 26 / 12%), inset 0 -2px 4px rgb(255 255 255 / 90%), 0 2px 0 rgb(255 255 255 / 75%)',
        'clay-pressed': 'inset 0 3px 6px rgb(114 67 22 / 20%), 0 1px 0 rgb(137 82 28 / 30%)',
        'clay-bubble': 'inset 0 2px 4px rgb(255 255 255 / 75%), 0 3px 8px rgb(112 68 30 / 10%)',
      },
    },
  },
  plugins: [],
}
