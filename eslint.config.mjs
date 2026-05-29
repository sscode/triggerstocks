import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = [
  {
    ignores: [".next/**", ".trigger/**", ".data/**", "dist/**", "coverage/**"],
  },
  ...nextVitals,
];

export default eslintConfig;
