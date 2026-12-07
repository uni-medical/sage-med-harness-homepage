import { describe, expect, it } from "vitest";
import { attributeGroups, hasAttributes } from "../src/lib/graphAttributes";
import type { ComponentCapability } from "../src/lib/components";

const capability = (overrides: Partial<ComponentCapability>): ComponentCapability => ({
  domain: "Genomics", subdomain: "Epigenomics", task: "query", inputs: [], outputs: [], databases: [], ...overrides,
});

describe("graph node attribute groups (paper attribute relations)", () => {
  it("groups capabilities into provides, belongs_to, has_input and has_output, and keeps tags", () => {
    // Arrange
    const detail = {
      tags: ["encode", "chip-seq"],
      capabilities: [
        capability({ task: "Search experiments", inputs: ["assay type"], outputs: ["experiment list"] }),
        capability({ domain: "Genomics", subdomain: "Chromatin", task: "Download files", inputs: ["accession"], outputs: ["BAM file"] }),
      ],
    };

    // Act
    const groups = attributeGroups(detail);

    // Assert
    expect(groups.provides).toEqual({ items: ["Search experiments", "Download files"], more: 0 });
    expect(groups.belongsTo).toEqual({ items: [{ subdomain: "Epigenomics", domain: "Genomics" }, { subdomain: "Chromatin", domain: "Genomics" }], more: 0 });
    expect(groups.tags).toEqual({ items: ["encode", "chip-seq"], more: 0 });
    expect(groups.inputs).toEqual({ items: ["assay type", "accession"], more: 0 });
    expect(groups.outputs).toEqual({ items: ["experiment list", "BAM file"], more: 0 });
    expect(hasAttributes(groups)).toBe(true);
  });

  it("drops blanks and case-insensitive duplicates, keeping the first spelling", () => {
    const detail = {
      tags: ["ENCODE", "encode", "  ", " Encode "],
      capabilities: [
        capability({ task: "Query", inputs: ["Gene", "gene"] }),
        capability({ task: "query ", inputs: [""] }),
        capability({ subdomain: "epigenomics", domain: "genomics" }),
      ],
    };

    const groups = attributeGroups(detail);

    expect(groups.tags.items).toEqual(["ENCODE"]);
    expect(groups.provides.items).toEqual(["Query"]);
    expect(groups.inputs.items).toEqual(["Gene"]);
    expect(groups.belongsTo.items).toEqual([{ subdomain: "Epigenomics", domain: "Genomics" }]);
  });

  it("truncates each group to the limit and counts the rest", () => {
    const detail = { tags: ["a", "b", "c", "d", "e"], capabilities: [] };

    const groups = attributeGroups(detail, 3);

    expect(groups.tags).toEqual({ items: ["a", "b", "c"], more: 2 });
  });

  it("keeps a domain without a subdomain and skips capabilities with neither", () => {
    const detail = { tags: [], capabilities: [capability({ subdomain: "", domain: "Imaging" }), capability({ subdomain: " ", domain: "" })] };

    const groups = attributeGroups(detail);

    expect(groups.belongsTo.items).toEqual([{ subdomain: "", domain: "Imaging" }]);
  });

  it("returns empty groups for a mechanism plugin without capabilities or tags", () => {
    const groups = attributeGroups({ tags: [], capabilities: [] });

    expect(hasAttributes(groups)).toBe(false);
    expect(groups.provides).toEqual({ items: [], more: 0 });
  });

  it("does not modify the detail it reads", () => {
    const detail = Object.freeze({ tags: Object.freeze(["b", "a"]), capabilities: Object.freeze([Object.freeze(capability({}))]) });

    expect(() => attributeGroups(detail)).not.toThrow();
    expect(detail.tags).toEqual(["b", "a"]);
  });
});
