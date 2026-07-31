/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          hover: 'hsl(var(--primary-hover))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--destructive-soft))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
          hover: 'hsl(var(--accent-hover))',
          soft: 'hsl(var(--accent-soft))'
        },
        highlight: {
          DEFAULT: 'hsl(var(--highlight))',
          foreground: 'hsl(var(--highlight-foreground))',
          soft: 'hsl(var(--highlight-soft))'
        },
        apricot: {
          DEFAULT: 'hsl(var(--apricot))',
          hover: 'hsl(var(--apricot-hover))',
          soft: 'hsl(var(--apricot-soft))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          soft: 'hsl(var(--success-soft))',
          hover: 'hsl(var(--success-hover))'
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))'
        },
        info: {
          DEFAULT: 'hsl(var(--info))',
          foreground: 'hsl(var(--info-foreground))',
          hover: 'hsl(var(--info-hover))',
          soft: 'hsl(var(--info-soft))'
        },
        navy: {
          DEFAULT: 'hsl(var(--navy))',
          hover: 'hsl(var(--navy-hover))',
          soft: 'hsl(var(--navy-soft))'
        },
        table: {
          empty: 'hsl(var(--table-empty))',
          occupied: 'hsl(var(--table-occupied))',
          bill: 'hsl(var(--table-bill))',
          reserved: 'hsl(var(--table-reserved))',
          inactive: 'hsl(var(--table-inactive))',
          'empty-bg': 'hsl(var(--table-empty-bg))',
          'occupied-bg': 'hsl(var(--table-occupied-bg))',
          'bill-bg': 'hsl(var(--table-bill-bg))',
          'reserved-bg': 'hsl(var(--table-reserved-bg))',
          'empty-border': 'hsl(var(--table-empty-border))',
          'occupied-border': 'hsl(var(--table-occupied-border))'
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar))',
          hover: 'hsl(var(--sidebar-hover))',
          active: 'hsl(var(--sidebar-active))',
          icon: 'hsl(var(--sidebar-icon))',
          text: 'hsl(var(--sidebar-text))',
          muted: 'hsl(var(--sidebar-muted))'
        },
        /* Legacy aliases → new palette */
        espresso: 'hsl(var(--espresso))',
        terracotta: 'hsl(var(--terracotta))',
        caramel: 'hsl(var(--caramel))',
        sage: 'hsl(var(--sage))',
        faint: 'hsl(var(--faint))',
        violet: {
          DEFAULT: 'hsl(var(--violet))',
          soft: 'hsl(var(--violet-soft))'
        }
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
        modal: 'var(--modal-radius)'
      },
      fontFamily: {
        sans: ['"DM Sans"', 'Segoe UI', 'sans-serif'],
        display: ['"DM Sans"', 'Segoe UI', 'sans-serif'],
        mono: ['"DM Sans"', 'Consolas', 'monospace']
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        lift: 'var(--shadow-lift)',
        coral: 'var(--shadow-coral)'
      },
      maxWidth: {
        content: '1560px'
      },
      keyframes: {
        'toast-in': {
          from: { opacity: '0', transform: 'translateX(16px)' },
          to: { opacity: '1', transform: 'translateX(0)' }
        },
        'drawer-in': {
          from: { opacity: '0', transform: 'translateX(20px)' },
          to: { opacity: '1', transform: 'translateX(0)' }
        }
      },
      animation: {
        'toast-in': 'toast-in 200ms cubic-bezier(0.4, 0, 0.2, 1)',
        'drawer-in': 'drawer-in 240ms cubic-bezier(0.4, 0, 0.2, 1)'
      },
      transitionTimingFunction: {
        cafe: 'cubic-bezier(0.4, 0, 0.2, 1)'
      },
      transitionDuration: {
        btn: '180ms'
      }
    }
  },
  plugins: [require('tailwindcss-animate')]
}
