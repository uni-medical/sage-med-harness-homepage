import { useEffect, useRef } from "react";
import { ATTRIBUTE_RELATIONS } from "../lib/componentCopy";
import { paperRelationOf } from "../lib/components";
import { attributeGroups, hasAttributes, type AttributeGroups, type DomainPath } from "../lib/graphAttributes";
import { useComponentCopy } from "../state/useComponentCopy";
import { useComponentDetail } from "../state/useComponents";
import type { GraphNode } from "./CandidateGraph";

/** What a node card describes: the centre of the map or one of its neighbours. */
export type CardTarget =
  | { centre: true; key: string; name: string; memberIds: string[]; memberCount: number }
  | (GraphNode & { centre: false });

const GROUP_ORDER: readonly (keyof AttributeGroups)[] = ["provides", "belongsTo", "tags", "inputs", "outputs"];

const pathText = (path: DomainPath) => (path.subdomain ? `${path.subdomain} → ${path.domain}` : path.domain);

function RelationToCentre({ target, centreName }: { target: CardTarget; centreName: string }) {
  const { c, relations, e } = useComponentCopy();
  if (target.centre) return <p className="graph-card-relation">{c.cardIsCentre}</p>;
  if (target.kind === "catalogue") {
    return <div className="graph-card-relation">
      <span className="graph-card-label">{c.relation} · {centreName}</span>
      <ul>{target.relations.map(relation => {
        const paper = paperRelationOf(relation.type);
        return <li key={`${relation.type}-${relation.direction}`}><code className={`paper-chip paper-${paper}`}>{paper}</code> {relations[relation.type][relation.direction]}</li>;
      })}</ul>
    </div>;
  }
  return <div className="graph-card-relation">
    <span className="graph-card-label">{c.cardRetrieval} · {centreName}</span>
    <ul>
      {target.sameRepository.length > 0 && <li>{c.sameRepository}: {target.sameRepository.join(", ")}</li>}
      {target.shared.length > 0 && <li>{c.sharedWords}: {target.shared.map(e).join(" · ")}</li>}
    </ul>
  </div>;
}

function Attributes({ groups }: { groups: AttributeGroups }) {
  const { c, attributes } = useComponentCopy();
  if (!hasAttributes(groups)) return <p className="graph-card-note">{c.cardNoAttributes}</p>;
  return <dl className="graph-card-attrs">{GROUP_ORDER.map(key => {
    const group = groups[key];
    if (!group.items.length) return null;
    const texts = key === "belongsTo" ? groups.belongsTo.items.map(pathText) : groups[key as Exclude<keyof AttributeGroups, "belongsTo">].items;
    return <div key={key} className={`graph-card-attr attr-${key}`}>
      <dt><code>{ATTRIBUTE_RELATIONS[key]}</code> {attributes[key]}</dt>
      <dd><ul>{texts.map(text => <li key={text}>{text}</li>)}{group.more > 0 && <li className="is-more">+{group.more}</li>}</ul></dd>
    </div>;
  })}</dl>;
}

/** Card for a clicked node: its relation to the centre and its attributes, grouped as in the paper. */
export function GraphNodeCard({ id, target, centreName, onClose, onRecenter, onOpenDetail }: {
  id: string;
  target: CardTarget;
  centreName: string;
  onClose: () => void;
  onRecenter?: () => void;
  onOpenDetail: (id: string) => void;
}) {
  const { c, kindOf, descriptionOf } = useComponentCopy();
  const firstId = target.memberIds[0] ?? null;
  const { detail, loading } = useComponentDetail(firstId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Move focus to the card when it opens, so keyboard users land on it and it scrolls into view below the map on narrow screens.
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); headingRef.current?.scrollIntoView({ block: "nearest" }); }, []);
  const records = `${target.memberCount} ${target.memberCount === 1 ? c.sourceRecord : c.sourceRecords}`;

  return <aside id={id} className="graph-card" aria-label={target.name}
    onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <div className="graph-card-head">
      <div>
        <h3 ref={headingRef} tabIndex={-1}>{target.name}</h3>
        <small>{detail ? `${kindOf(detail)} · ` : ""}{records}</small>
      </div>
      <button type="button" className="graph-card-close" aria-label={c.close} title={c.close} onClick={onClose}>×</button>
    </div>
    <RelationToCentre target={target} centreName={centreName}/>
    {loading ? <p className="graph-card-note">{c.cardLoading}</p>
      : !detail ? <p className="graph-card-note">{c.cardLoadError}</p>
      : <>
        {descriptionOf(detail) && <p className="graph-card-desc">{descriptionOf(detail)}</p>}
        <span className="graph-card-label">{c.cardAttributes}{target.memberCount > 1 ? ` · ${c.cardFirstRecord}` : ""}</span>
        <Attributes groups={attributeGroups(detail)}/>
      </>}
    <div className="graph-card-actions">
      {onRecenter && <button type="button" className="dialog-secondary" onClick={onRecenter}>{c.cardCentre}</button>}
      {firstId && <button type="button" className="dialog-secondary" onClick={() => onOpenDetail(firstId)}>{c.cardProfile}</button>}
    </div>
  </aside>;
}
