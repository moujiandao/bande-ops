export const lanes = {
  ideas: "Product Ideas",
  supplier: "Working with Supplier",
  production: "In Production",
  launched: "Launched",
};
export type Lane = keyof typeof lanes;
export type Card = {
  id: string;
  title: string;
  swimlane: Lane;
  is_archived: boolean;
  updated_at: string;
  content_updated_at?: string | null;
  google_doc_id?: string | null;
  summary?: Pick<import('./summary').CardSummary, 'short_summary' | 'checklist_json' | 'source_updated_at'> | null;
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/;

export function parseChange(form: FormData) {
  const operation = form.get("operation");
  const title = form.get("title");
  const new_title = typeof title === "string" ? title.trim() : "";
  if (operation === "create" || operation === "rename") {
    if (!new_title || new_title.length > 200 || new_title.includes("\0")) {
      return "Enter a title between 1 and 200 characters.";
    }
    if (operation === "create") return { operation, new_title };
  }

  const card_id = form.get("id");
  const expected_update = form.get("updated_at");
  if (typeof card_id !== "string" || !uuid.test(card_id) ||
      typeof expected_update !== "string" || !timestamp.test(expected_update) ||
      !Number.isFinite(Date.parse(expected_update))) {
    return "Invalid card version. Reload the board and try again.";
  }
  const target = { card_id, expected_update };
  switch (operation) {
    case "rename":
      return { operation, ...target, new_title };
    case "archive":
      return { operation, ...target };
    case "move":
    case "restore": {
      const destination = form.get("destination");
      if (typeof destination !== "string" || !Object.hasOwn(lanes, destination)) {
        return "Choose a valid lane.";
      }
      return { operation, ...target, destination };
    }
    case "up":
    case "down": {
      const neighbor_id = form.get("neighbor");
      if (typeof neighbor_id !== "string" || !uuid.test(neighbor_id) || neighbor_id === card_id) {
        return "Invalid order. Reload the board and try again.";
      }
      return { operation, ...target, neighbor_id };
    }
    default:
      return "Unknown card action.";
  }
}
