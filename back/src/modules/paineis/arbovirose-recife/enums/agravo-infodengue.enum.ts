// Agravos de gold.arbovirose_recife (CHECK em dados/sql/schema.sql, DEC-047).
// A pipeline só coleta dengue e chikungunya: o InfoDengue parou a zika em 2024.
export enum AgravoInfoDengue {
  Dengue = 'dengue',
  Chikungunya = 'chikungunya',
}
