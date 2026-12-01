import { z } from "zod";

export interface Plant {
  id: string;
  plantCode: string;
  commonName: string;
  scientificName: string;
  family: string;
  status: "Critically Endangered" | "Endangered" | "Vulnerable" | "Least Concern";
  description: string;
  imageUrl?: string;
}

export const initialPlants: Plant[] = [
  {
    id: "demo-1",
    plantCode: "PL-NIAH-001",
    commonName: "Corpse Flower",
    scientificName: "Rafflesia arnoldii",
    family: "Rafflesiaceae",
    status: "Critically Endangered",
    description: "Famous for producing the largest individual flower on Earth, emitting a strong odor of decaying flesh.",
    imageUrl: "https://images.unsplash.com/photo-1596726694857-41a4a4d2572b?auto=format&fit=crop&w=600&q=80"
  },
  {
    id: "demo-2",
    plantCode: "PL-NIAH-002",
    commonName: "Engkabang Jantong",
    scientificName: "Shorea macrophylla",
    family: "Dipterocarpaceae",
    status: "Vulnerable",
    description: "Endemic to Borneo, valued for its oil-rich illipe nuts and critical canopy contributions in peat swamp forests.",
    imageUrl: "https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=600&q=80"
  },
  {
    id: "demo-3",
    plantCode: "PL-NIAH-003",
    commonName: "Fanged Pitcher Plant",
    scientificName: "Nepenthes bicalcarata",
    family: "Nepenthaceae",
    status: "Vulnerable",
    description: "Distinctive carnivorous pitcher plant characterized by two thorn-like projections beneath the peristome lid.",
    imageUrl: "https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=600&q=80"
  }
];

const storageKey = "neuon_demo_catalog_v1";
const statuses = ["Critically Endangered", "Endangered", "Vulnerable", "Least Concern"] as const;
export const plantSchema = z.object({
  plantCode: z.string().trim().min(1, "Enter a species code").max(40).regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers, and hyphens"),
  commonName: z.string().trim().min(1, "Enter a common name").max(120),
  scientificName: z.string().trim().min(1, "Enter a scientific name").max(160),
  family: z.string().trim().min(1, "Enter a family").max(120),
  status: z.enum(statuses),
  description: z.string().trim().max(2000),
  imageUrl: z.union([z.literal(""), z.url().refine(value => value.startsWith("https://"), "Use an HTTPS image URL")]),
});
const storedPlantsSchema = z.array(plantSchema.extend({ id: z.string().min(1) }));
export type PlantForm = z.infer<typeof plantSchema>;

export function loadDemoPlants(): Plant[] {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) {
      const parsed = storedPlantsSchema.safeParse(JSON.parse(saved));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // Browser storage can be unavailable; the sample catalog still works.
  }
  return initialPlants;
}
