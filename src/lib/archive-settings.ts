export type ArchivedSections = {
  stockAndPurchasesEnabled: boolean;
  expensesEnabled: boolean;
};

export function getArchivedSections(settings: string | null | undefined): ArchivedSections {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = settings ? JSON.parse(settings) as Record<string, unknown> : {};
  } catch {
    parsed = {};
  }

  return {
    stockAndPurchasesEnabled: parsed.stockAndPurchasesEnabled === true,
    expensesEnabled: parsed.expensesEnabled === true,
  };
}
