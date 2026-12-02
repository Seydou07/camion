export type EtatStock = "rupture" | "bas" | "ok";
export type TypeMouvement = "ENTREE" | "SORTIE" | "INVENTAIRE";

export interface Article {
  id: number;
  reference: string;
  designation: string;
  categorie: string;
  unite: string;
  quantite: number;
  seuilAlerte: number;
  coutMoyen: number;
  emplacement: string | null;
  fournisseur: string | null;
  notes: string | null;
  actif: boolean;
  createdAt: string;
  updatedAt: string;
  valeur: number;
  etat: EtatStock;
  sortiesMois?: number;
  derniereEntree?: string | null;
}

export interface Mouvement {
  id: number;
  articleId: number;
  type: TypeMouvement;
  quantite: number;
  prixUnitaire: number;
  stockApres: number;
  date: string;
  camionId: number | null;
  reparationId: number | null;
  fournisseur: string | null;
  pieceJustificative: string | null;
  commentaire: string | null;
  article?: { id: number; reference: string; designation: string; unite: string };
  camion: { id: number; immatriculation: string } | null;
  reparation?: { id: number; reference: string | null } | null;
  utilisateur: { id: number; name: string } | null;
}

export interface ArticleDetail extends Article {
  mouvements: Mouvement[];
}

export interface CamionOption {
  id: number;
  immatriculation: string;
  marque?: string;
  statut?: string;
}
