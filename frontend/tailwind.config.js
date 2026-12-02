import animate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1.25rem", screens: { "2xl": "1480px" } },
    extend: {
      fontFamily: { sans: ["Onest", "Manrope", "system-ui", "Segoe UI", "sans-serif"] },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        // bento aksentlari
        lime: { DEFAULT: "#D4F25A", ink: "#1A1F00", soft: "#EEF9C4" },
        orange: { DEFAULT: "#F47A2C", soft: "#FFF1E6" },
        violet: { DEFAULT: "#6E56F5", soft: "#EEEBFE" },
        lilac: "#E9C8F5",
        ink: { DEFAULT: "#111111", 2: "#1C1C1C", 3: "#262626" },
        amber: "#F4B740",
        danger: "#E5484D",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 8px)",
        sm: "calc(var(--radius) - 12px)",
        "4xl": "2rem",
      },
      boxShadow: { soft: "0 1px 2px rgba(0,0,0,.04), 0 8px 24px -12px rgba(0,0,0,.08)" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        pulse2: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".35" } },
      },
      animation: { "fade-up": "fade-up .35s ease both", pulse2: "pulse2 1.6s ease-in-out infinite" },
    },
  },
  plugins: [animate],
};
