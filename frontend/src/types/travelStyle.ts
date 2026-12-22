export const styleLabels = {
  pace: "Travel pace", languages: "Languages", interests: "Interests", origin: "Home city or region",
};
export type StyleField = keyof typeof styleLabels;
export type VisibleStyle = Partial<Record<StyleField, string>>;
export type TravelStyle = Record<StyleField, string> & {
  publicFields: StyleField[];
  introductionFields: StyleField[];
};
