/* Contrato tipográfico executável.
 *
 * A interface não escolhe apenas um corpo: escolhe um papel, com corpo,
 * entrelinha e peso. O catálogo importa esta tabela diretamente para não
 * voltar a documentar combinações que o portão reprova.
 */
export const PAPEIS_TIPOGRAFICOS = [
  { id: "display-large", nome: "Display/Large", peso: 760, desktop: [64, 72], mobile: [40, 48] },
  { id: "heading-xl", nome: "Heading/XL", peso: 700, desktop: [48, 56], mobile: [32, 40] },
  { id: "heading-lg", nome: "Heading/LG", peso: 700, desktop: [40, 48], mobile: [28, 36] },
  { id: "heading-md", nome: "Heading/MD", peso: 700, desktop: [32, 40], mobile: [24, 32] },
  { id: "heading-sm", nome: "Heading/SM", peso: 700, desktop: [28, 36], mobile: [22, 30] },
  { id: "heading-xs", nome: "Heading/XS", peso: 700, desktop: [24, 32], mobile: [20, 28] },
  { id: "body-large", nome: "Body/Large", peso: 400, desktop: [24, 32], mobile: [20, 28] },
  { id: "body-medium", nome: "Body/Medium", peso: 400, desktop: [20, 30], mobile: [18, 27] },
  { id: "label-large", nome: "Label/Large", peso: 400, desktop: [18, 26], mobile: [18, 26] },
  { id: "body-small", nome: "Body/Small", peso: 400, desktop: [16, 24], mobile: [16, 24] },
  { id: "label-small", nome: "Label/Small", peso: 400, desktop: [14, 22], mobile: [14, 22] },
];

export const CORPOS_TIPOGRAFICOS_DESKTOP = [14, 16, 18, 20, 24, 28, 32, 40, 48, 64];
