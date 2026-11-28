module.exports = {
  content: [
    "./frontend/**/*.html",
    "./frontend/**/*.js",
    "./frontend/**/*.ts",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "sans-serif"],
      },
      colors: {
        fatec: {
          red: "#B20000",
          darkred: "#8A0000",
          lightred: "#FFF1F1",
          dark: "#1E242B",
          slate: "#4A5568",
          border: "#E2E8F0",
        },
      },
    },
  },
  plugins: [],
};
