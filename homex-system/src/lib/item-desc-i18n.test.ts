import { describe, it, expect } from "vitest";
import { translateItemDesc, normalizeKitchenBoard } from "./item-desc-i18n";

// Kitchens were historically mislabelled "مطبخ MDF"; the correct board is HMR.
describe("kitchen board label MDF → HMR", () => {
  it("normalizeKitchenBoard rewrites the exact kitchen phrase", () => {
    expect(normalizeKitchenBoard("مطبخ MDF - 2 Unit - 6م")).toBe("مطبخ HMR - 2 Unit - 6م");
  });

  it("leaves a bare MDF on another product untouched", () => {
    // Only the "مطبخ MDF" phrase is scoped; a standalone MDF stays as-is.
    expect(normalizeKitchenBoard("لوح MDF")).toBe("لوح MDF");
  });

  it("Arabic view shows HMR for a legacy quote", () => {
    expect(translateItemDesc("مطبخ MDF - 2 Unit - 6م", "ar")).toBe("مطبخ HMR - 2 Unit - 6م");
  });

  it("English view shows Kitchen HMR for a legacy quote", () => {
    expect(translateItemDesc("مطبخ MDF - 6م", "en")).toContain("Kitchen HMR");
    expect(translateItemDesc("مطبخ MDF - 6م", "en")).not.toContain("MDF");
  });

  it("English view shows Kitchen HMR for a new quote", () => {
    expect(translateItemDesc("مطبخ HMR - 6م", "en")).toContain("Kitchen HMR");
  });
});
