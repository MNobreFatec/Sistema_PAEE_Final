export const CATEGORIAS_DEFICIENCIA = [
  "CEGO",
  "SURDO",
  "AUTISMO",
  "INTELECTUAL",
] as const;

export type CategoriaDeficiencia =
  (typeof CATEGORIAS_DEFICIENCIA)[number];
