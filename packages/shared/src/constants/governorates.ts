// 18 Iraqi governorates. Slug is the canonical identifier stored on
// orders.shipping_address.governorate; the Arabic label is shown in UI.

export interface Governorate {
  slug: string;
  ar: string;
}

export const GOVERNORATES: ReadonlyArray<Governorate> = [
  { slug: "baghdad",     ar: "بغداد" },
  { slug: "basra",       ar: "البصرة" },
  { slug: "nineveh",     ar: "نينوى" },
  { slug: "erbil",       ar: "أربيل" },
  { slug: "sulaymaniyah", ar: "السليمانية" },
  { slug: "duhok",       ar: "دهوك" },
  { slug: "kirkuk",      ar: "كركوك" },
  { slug: "anbar",       ar: "الأنبار" },
  { slug: "saladin",     ar: "صلاح الدين" },
  { slug: "diyala",      ar: "ديالى" },
  { slug: "babil",       ar: "بابل" },
  { slug: "karbala",     ar: "كربلاء" },
  { slug: "najaf",       ar: "النجف" },
  { slug: "qadisiyyah",  ar: "القادسية" },
  { slug: "wasit",       ar: "واسط" },
  { slug: "maysan",      ar: "ميسان" },
  { slug: "muthanna",    ar: "المثنى" },
  { slug: "dhi-qar",     ar: "ذي قار" },
];

export const GOVERNORATE_SLUGS: ReadonlyArray<string> = GOVERNORATES.map((g) => g.slug);
