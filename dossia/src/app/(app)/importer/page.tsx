import { getAppData } from "@/lib/db/app-data";
import { Importer } from "./Importer";
import { PATIENT_WARNING } from "@/lib/copy";


export default async function ImporterPage({ searchParams }: { searchParams: Promise<{ document?: string; erreur?: string; partage?: string }> }) {
  const { document, erreur, partage } = await searchParams;
  const { snapshot } = await getAppData();
  return (
    <div className="space-y-4">
      <h1 className="h1">Importer un document</h1>
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">⚠️ {PATIENT_WARNING}</p>
      <Importer dossiers={snapshot.dossiers.map((d) => ({ id: d.id, title: d.title }))} sharedDocumentId={document} sharedError={erreur} fromShare={partage === "1"} />
    </div>
  );
}
