import { api } from "@/src/api/client";
import { unwrap } from "@/src/api/unwrap";
import { quoteBody, type PackageCatalogue, type PackageDraft, type PackageQuote } from "@/src/domain/packages";

export const packagesService = {
  /** The task lists, conditions, add-ons, discount tiers, families and the VIP contact. Read-only. */
  async catalogue(): Promise<PackageCatalogue> {
    return unwrap(api.GET("/api/v1/packages/catalogue"));
  },

  /** Which family the choices lead to and the price of every tier. A POST only because the selection is a list: it changes nothing. */
  async quote(draft: PackageDraft): Promise<PackageQuote> {
    return unwrap(api.POST("/api/v1/packages/quote", { body: quoteBody(draft) }));
  },
};
