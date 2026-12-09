/** @type {import('tailwindcss').Config} */
// Palette « bleu et blanc » : un bleu encre (brand-900) pour les surfaces fortes, un bleu vif (brand-600) pour l'action,
// des bleus très clairs pour les fonds. Les gris (slate) sont volontairement teintés de bleu : tout reste dans la même famille.
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', "system-ui", "Segoe UI", "sans-serif"],
        serif: ["Newsreader", "Georgia", '"Times New Roman"', "serif"],
      },
      colors: {
        brand: {
          50: "#EEF5FF", 100: "#DCEAFF", 200: "#BDD6FF", 300: "#8FB8FF", 400: "#5C95F5",
          500: "#2F6FE4", 600: "#1E58C8", 700: "#1846A3", 800: "#143A86", 900: "#0E2A66", 950: "#091B45",
        },
        slate: {
          50: "#F5F9FF", 100: "#E9F1FC", 200: "#D6E3F5", 300: "#B8CAE5", 400: "#8499BA",
          500: "#5F7599", 600: "#455C80", 700: "#2F4667", 800: "#1B3050", 900: "#0F2243", 950: "#09172F",
        },
      },
      boxShadow: {
        soft: "0 1px 2px rgb(14 42 102 / 0.05), 0 6px 20px -8px rgb(14 42 102 / 0.12)",
        lift: "0 2px 4px rgb(14 42 102 / 0.06), 0 14px 32px -12px rgb(14 42 102 / 0.22)",
      },
    },
  },
  plugins: [],
};
