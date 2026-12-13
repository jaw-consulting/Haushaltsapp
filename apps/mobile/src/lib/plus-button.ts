/**
 * Der eine Plus-Knopf (U2) gehört zur Navigation, nicht zum Bildschirm, damit er nie über Inhalt liegt.
 * Ein Bildschirm kann ihn für sich übernehmen (z. B. Einkauf: Eingabefeld öffnen), sonst gilt "Neues Ämtli".
 */
type Handler = () => void;
const handlers = new Map<string, Handler>();

export function setPlusHandler(route: string, handler: Handler | null) {
  if (handler) handlers.set(route, handler);
  else handlers.delete(route);
}

export function plusHandler(route: string): Handler | undefined {
  return handlers.get(route);
}
