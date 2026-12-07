import type { ComponentCapability } from "./components";

/** Chips shown per attribute group before the rest collapse into "+N". */
export const ATTRIBUTE_LIMIT = 8;

export interface AttributeList<T> { items: T[]; more: number; }
export interface DomainPath { subdomain: string; domain: string; }

/** A component's attributes grouped by the paper's attribute relations. */
export interface AttributeGroups {
  /** provides → Capability (the task each capability performs). */
  provides: AttributeList<string>;
  /** belongs_to → Subdomain → Domain. */
  belongsTo: AttributeList<DomainPath>;
  tags: AttributeList<string>;
  inputs: AttributeList<string>;
  outputs: AttributeList<string>;
}

type AttributeSource = { readonly tags: readonly string[]; readonly capabilities: readonly Readonly<ComponentCapability>[] };

/** Unique values by case-insensitive key, keeping the first spelling and order. */
function unique<T>(values: readonly T[], keyOf: (value: T) => string): T[] {
  const seen = new Set<string>();
  return values.filter(value => {
    const key = keyOf(value).toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function limited<T>(values: T[], limit: number): AttributeList<T> {
  return { items: values.slice(0, limit), more: Math.max(0, values.length - limit) };
}

const trimmed = (values: readonly string[]) => values.map(value => value.trim()).filter(Boolean);

export function attributeGroups(detail: AttributeSource, limit = ATTRIBUTE_LIMIT): AttributeGroups {
  const capabilities = detail.capabilities;
  const paths = capabilities.map(capability => ({ subdomain: capability.subdomain.trim(), domain: capability.domain.trim() }));
  return {
    provides: limited(unique(trimmed(capabilities.map(capability => capability.task)), value => value), limit),
    belongsTo: limited(unique(paths, path => path.subdomain || path.domain ? `${path.domain}|${path.subdomain}` : ""), limit),
    tags: limited(unique(trimmed(detail.tags), value => value), limit),
    inputs: limited(unique(trimmed(capabilities.flatMap(capability => capability.inputs)), value => value), limit),
    outputs: limited(unique(trimmed(capabilities.flatMap(capability => capability.outputs)), value => value), limit),
  };
}

export function hasAttributes(groups: AttributeGroups): boolean {
  return Object.values(groups).some(group => group.items.length > 0);
}

