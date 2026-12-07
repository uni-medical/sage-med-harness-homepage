import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { CandidateGroup, NeighbourLink } from "../lib/capabilitySearch";
import { PAPER_RELATIONS, paperRelationOf, type PaperRelation, type RelationType } from "../lib/components";
import { clampPoint, isDrag, withOverride } from "../lib/graphDrag";
import { ringPositions, wrapLabel, type RadarPoint } from "../lib/radar";
import { useComponentCopy } from "../state/useComponentCopy";
import { GraphNodeCard, type CardTarget } from "./GraphNodeCard";

const WIDTH = 860;
const HEIGHT = 600;
const BOUNDS = { width: WIDTH, height: HEIGHT };
const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 };
const INNER_RING = 140;
const OUTER_RING = 262;
const DEFAULT_INNER = 6;
const CENTRE_RADIUS = 66;
const DRAG_MARGIN = 24;
const CARD_ID = "graph-node-card";

/** A node around the selected group: a catalogue relation (inner ring) or a search candidate (outer ring). */
export interface GraphNode {
  key: string;
  name: string;
  memberIds: string[];
  memberCount: number;
  kind: "catalogue" | "retrieval";
  relations: { type: RelationType; direction: "out" | "in" }[];
  sameRepository: string[];
  shared: string[];
  similarity: number;
}

/** A pointer press on a node; `offset` keeps the grab point under the pointer while dragging. */
interface Press { key: string; pointerId: number; start: RadarPoint; offset: RadarPoint; moved: boolean; }

const nodeRadius = (node: GraphNode) => 9 + Math.min(9, Math.log2(node.memberCount + 1) * 3);

function layout(count: number, inner: number): RadarPoint[] {
  const outer = count - inner;
  const innerPoints = ringPositions(inner, INNER_RING, CENTER);
  const outerPoints = Array.from({ length: outer }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * (index + 0.5)) / Math.max(outer, 1);
    return { x: CENTER.x + Math.cos(angle) * OUTER_RING, y: CENTER.y + Math.sin(angle) * OUTER_RING * 0.86 };
  });
  return [...innerPoints, ...outerPoints];
}

/** Line from the centre circle's edge to the node's edge, so arrowheads stay visible. */
function trimmedEdge(point: RadarPoint, radius: number) {
  const dx = point.x - CENTER.x;
  const dy = point.y - CENTER.y;
  const length = Math.hypot(dx, dy) || 1;
  const start = (CENTRE_RADIUS + 4) / length;
  const end = (radius + 4) / length;
  return { x1: CENTER.x + dx * start, y1: CENTER.y + dy * start, x2: point.x - dx * end, y2: point.y - dy * end };
}

/** The paper relation that colours a catalogue node: its first (highest-ranked) relation. */
const primaryRelation = (node: GraphNode): PaperRelation => paperRelationOf(node.relations[0].type);

/** Paper relation names of a node, without repeats, e.g. "requires / composes_with". */
const paperNames = (node: GraphNode) => [...new Set(node.relations.map(relation => paperRelationOf(relation.type)))].join(" / ");

/** Arrowheads for a catalogue edge; alternative_to is symmetric in the paper, so it points both ways. */
function arrowMarkers(node: GraphNode) {
  const marker = `url(#graph-arrow-${primaryRelation(node)})`;
  const symmetric = primaryRelation(node) === "alternative_to";
  const outgoing = symmetric || node.relations.some(relation => relation.direction === "out");
  const incoming = symmetric || node.relations.some(relation => relation.direction === "in");
  return { markerEnd: outgoing ? marker : undefined, markerStart: incoming ? marker : undefined };
}

export function CandidateGraph({ selected, nodes, links, onRecenter, onOpenDetail }: {
  selected: CandidateGroup;
  nodes: GraphNode[];
  links: NeighbourLink[];
  onRecenter: (node: GraphNode) => void;
  onOpenDetail: (id: string) => void;
}) {
  const { c, types, mechanisms, relations: relationLabels, paperRelations, e } = useComponentCopy();
  const [active, setActive] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<ReadonlyMap<string, RadarPoint>>(() => new Map());
  const [dragging, setDragging] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pressRef = useRef<Press | null>(null);
  const suppressClickRef = useRef(false);

  const catalogueCount = nodes.filter(node => node.kind === "catalogue").length;
  const inner = catalogueCount > 0 ? catalogueCount : Math.min(nodes.length, DEFAULT_INNER);
  const positions = layout(nodes.length, inner);
  const position = new Map(nodes.map((node, index) => [node.key, overrides.get(node.key) ?? positions[index]]));
  const activeNode = nodes.find(node => node.key === active);
  const dimmed = (key: string) => active !== null && active !== key;
  const records = (count: number) => `${count} ${count === 1 ? c.sourceRecord : c.sourceRecords}`;
  const relationText = (node: GraphNode) => node.relations.map(relation => `${paperRelationOf(relation.type)} (${relationLabels[relation.type][relation.direction]})`).join(" / ");
  const toggle = (key: string) => setPinned(current => (current === key ? null : key));
  /** Close the card and give focus back to the node it described. */
  function closeCard() {
    const key = pinned;
    setPinned(null);
    if (key === null) return;
    requestAnimationFrame(() => {
      const element = [...(svgRef.current?.querySelectorAll<SVGGElement>("[data-node-key]") ?? [])].find(node => node.dataset.nodeKey === key);
      element?.focus();
    });
  }

  const pinnedNode = nodes.find(node => node.key === pinned);
  const target: CardTarget | null = pinned === selected.key
    ? { centre: true, key: selected.key, name: selected.name, memberIds: selected.members.map(member => member.id), memberCount: selected.members.length }
    : pinnedNode ? { ...pinnedNode, centre: false } : null;

  function svgPoint(clientX: number, clientY: number): RadarPoint | null {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }

  function endPress(event: PointerEvent<SVGGElement>, completed: boolean) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;
    // A press that moved was a drag: swallow the click the browser fires after it.
    suppressClickRef.current = completed && press.moved;
    pressRef.current = null;
    setDragging(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const dragHandlers = (key: string) => ({
    onPointerDown: (event: PointerEvent<SVGGElement>) => {
      if (event.button !== 0) return;
      suppressClickRef.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      const grab = svgPoint(event.clientX, event.clientY);
      const node = position.get(key);
      const offset = grab && node ? { x: node.x - grab.x, y: node.y - grab.y } : { x: 0, y: 0 };
      pressRef.current = { key, pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, offset, moved: false };
    },
    onPointerMove: (event: PointerEvent<SVGGElement>) => {
      const press = pressRef.current;
      if (!press || press.pointerId !== event.pointerId) return;
      // The release never reached us (e.g. a context menu took it): end the press instead of dragging with no button held.
      if (event.buttons === 0) { endPress(event, false); return; }
      if (!press.moved && !isDrag(press.start, { x: event.clientX, y: event.clientY })) return;
      if (!press.moved) {
        pressRef.current = { ...press, moved: true };
        setDragging(key);
      }
      const point = svgPoint(event.clientX, event.clientY);
      if (point) setOverrides(current => withOverride(current, key, clampPoint({ x: point.x + press.offset.x, y: point.y + press.offset.y }, BOUNDS, DRAG_MARGIN)));
    },
    onPointerUp: (event: PointerEvent<SVGGElement>) => endPress(event, true),
    onPointerCancel: (event: PointerEvent<SVGGElement>) => endPress(event, false),
    onLostPointerCapture: (event: PointerEvent<SVGGElement>) => endPress(event, false),
    onClick: () => {
      if (suppressClickRef.current) { suppressClickRef.current = false; return; }
      toggle(key);
    },
  });

  const keyboardOpen = (key: string) => (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(key); }
  };

  return <div className="candidate-graph-wrap">
    <div className={`graph-stage${target ? " has-card" : ""}`} onKeyDown={event => { if (event.key === "Escape" && pinned) closeCard(); }}>
      <svg ref={svgRef} className={`candidate-graph${dragging ? " is-dragging" : ""}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`${selected.name} · ${c.related}`}>
        <defs>
          {PAPER_RELATIONS.map(relation => <marker key={relation} id={`graph-arrow-${relation}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 10 5 0 10z" className={`graph-arrow paper-${relation}`}/>
          </marker>)}
        </defs>
        <circle className="graph-halo" cx={CENTER.x} cy={CENTER.y} r={OUTER_RING + 30}/>
        <circle className="graph-ring" cx={CENTER.x} cy={CENTER.y} r={INNER_RING}/>
        {links.map(link => {
          const from = position.get(link.from);
          const to = position.get(link.to);
          if (!from || !to) return null;
          const highlighted = active === link.from || active === link.to;
          return <line key={`${link.from}|${link.to}`} className={`graph-link${link.sameRepository ? " is-repository" : ""}${highlighted ? " is-active" : ""}${active && !highlighted ? " is-dimmed" : ""}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y}/>;
        })}
        {nodes.map(node => {
          const point = position.get(node.key)!;
          const state = `${active === node.key ? " is-active" : ""}${dimmed(node.key) ? " is-dimmed" : ""}`;
          if (node.kind === "catalogue") {
            return <line key={node.key} className={`graph-edge is-catalogue paper-${primaryRelation(node)}${state}`} {...trimmedEdge(point, nodeRadius(node))} {...arrowMarkers(node)}/>;
          }
          return <line key={node.key} className={`graph-edge${node.sameRepository.length ? " is-repository" : ""}${state}`} x1={CENTER.x} y1={CENTER.y} x2={point.x} y2={point.y} strokeWidth={1 + Math.min(1, node.similarity) * 2.5}/>;
        })}
        <g className={`graph-centre${pinned === selected.key ? " is-pinned" : ""}`} role="button" tabIndex={0} data-node-key={selected.key} aria-expanded={pinned === selected.key} aria-controls={pinned === selected.key ? CARD_ID : undefined} aria-label={selected.name}
          onClick={() => toggle(selected.key)} onKeyDown={keyboardOpen(selected.key)}>
          <title>{selected.name}</title>
          <circle cx={CENTER.x} cy={CENTER.y} r={CENTRE_RADIUS}/>
          {wrapLabel(selected.name, 14).map((line, index, lines) => <text key={line} x={CENTER.x} y={CENTER.y - 16 - (lines.length - 1) * 9 + index * 18} textAnchor="middle">{line}</text>)}
          <text className="graph-centre-sub" x={CENTER.x} y={CENTER.y + 14} textAnchor="middle">{selected.members[0].mechanism ? mechanisms[selected.members[0].mechanism] : types[selected.members[0].type]}</text>
          <text className="graph-centre-sub" x={CENTER.x} y={CENTER.y + 32} textAnchor="middle">{records(selected.members.length)}</text>
        </g>
        {nodes.map((node, index) => {
          const point = position.get(node.key)!;
          const radius = nodeRadius(node);
          const onInner = index < inner;
          const right = point.x >= CENTER.x - 4;
          const anchor = onInner ? "middle" : right ? "start" : "end";
          const labelX = onInner ? point.x : point.x + (right ? radius + 8 : -radius - 8);
          const lines = wrapLabel(node.name, onInner ? 14 : 16);
          const labelY = (line: number) => onInner ? point.y + radius + 14 + line * 15 : point.y - (lines.length - 1) * 8 + line * 16;
          const subtitle = node.kind === "catalogue" ? paperNames(node) : node.memberCount > 1 ? records(node.memberCount) : "";
          const classes = [
            "graph-node", `is-${node.kind}`,
            node.sameRepository.length ? "is-repository" : "",
            dimmed(node.key) ? "is-dimmed" : "",
            pinned === node.key ? "is-pinned" : "",
            dragging === node.key ? "is-dragging" : "",
            node.kind === "catalogue" ? `paper-${primaryRelation(node)}` : "",
          ].filter(Boolean).join(" ");
          return <g key={node.key} className={classes}
            role="button" tabIndex={0} data-node-key={node.key} aria-expanded={pinned === node.key} aria-controls={pinned === node.key ? CARD_ID : undefined} aria-label={`${node.name}${node.kind === "catalogue" ? ` · ${relationText(node)}` : ""}`}
            {...dragHandlers(node.key)}
            onMouseEnter={() => setActive(node.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(node.key)} onBlur={() => setActive(null)}
            onKeyDown={keyboardOpen(node.key)}>
            <title>{node.name}</title>
            <circle cx={point.x} cy={point.y} r={radius}/>
            {lines.map((line, lineIndex) => <text key={line} x={labelX} y={labelY(lineIndex)} textAnchor={anchor} dominantBaseline="middle">{line}</text>)}
            {subtitle && <text className="graph-node-sub" x={labelX} y={labelY(lines.length - 1) + 16} textAnchor={anchor} dominantBaseline="middle">{subtitle}</text>}
          </g>;
        })}
      </svg>
      {target && <GraphNodeCard key={target.key} id={CARD_ID} target={target} centreName={selected.name} onClose={closeCard}
        onRecenter={target.centre ? undefined : () => onRecenter(target)} onOpenDetail={onOpenDetail}/>}
    </div>
    <div className="graph-footer">
      <p className="graph-explain" aria-live="polite">{activeNode
        ? <><b>{activeNode.name}</b>
          {activeNode.kind === "catalogue" && <> · {c.catalogueRelation}: {relationText(activeNode)}</>}
          {activeNode.sameRepository.length > 0 && <> · {c.sameRepository}: {activeNode.sameRepository.join(", ")}</>}
          {activeNode.shared.length > 0 && <> · {c.sharedWords}: {activeNode.shared.map(e).join(" · ")}</>}</>
        : c.hoverHint}</p>
      <ul className="graph-legend">
        <li className="legend-relations"><span>{c.legendCatalogue}:</span>
          {PAPER_RELATIONS.map(relation => <span key={relation} className="legend-relation"><i className={`legend-catalogue paper-${relation}`} aria-hidden="true"/><code>{relation}</code> {paperRelations[relation]}</span>)}
        </li>
        <li><i className="legend-repository" aria-hidden="true"/>{c.legendRepository}</li>
        <li><i className="legend-shared" aria-hidden="true"/>{c.legendShared}</li>
        <li><i className="legend-size" aria-hidden="true"/>{c.legendSize}</li>
      </ul>
    </div>
  </div>;
}
