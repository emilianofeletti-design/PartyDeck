import React, { useState, useMemo } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Minimize2, Compass, RotateCcw } from 'lucide-react';
import { PlayerColor, TablePlayer } from '../types/game';
import {
  CONTINENTS,
  CONTINENT_ORDER,
  ContinentId,
  SEA_ROUTES,
  TERRITORIES,
  TERRITORY_MAP,
  TerritoryDef,
  TerritoryState,
} from '../data/risikoData';
import risikoParchmentMap from '../assets/images/risiko_parchment_world_map_1796142744936.jpg';

export const ARMY_COLOR_TOKENS: Record<
  PlayerColor,
  {
    fill: string;
    fillDark: string;
    stroke: string;
    text: string;
    badge: string;
    dot: string;
    name: string;
  }
> = {
  red: {
    fill: '#c81e1e',
    fillDark: '#7f1d1d',
    stroke: '#fee2e2',
    text: '#ffffff',
    badge: 'bg-red-700 text-red-50',
    dot: 'bg-red-500',
    name: 'Rosso',
  },
  blue: {
    fill: '#1d4ed8',
    fillDark: '#1e3a8a',
    stroke: '#dbeafe',
    text: '#ffffff',
    badge: 'bg-blue-700 text-blue-50',
    dot: 'bg-blue-500',
    name: 'Blu',
  },
  amber: {
    fill: '#d97706',
    fillDark: '#92400e',
    stroke: '#fef3c7',
    text: '#1c1208',
    badge: 'bg-amber-500 text-stone-950',
    dot: 'bg-amber-400',
    name: 'Giallo',
  },
  emerald: {
    fill: '#15803d',
    fillDark: '#14532d',
    stroke: '#dcfce7',
    text: '#ffffff',
    badge: 'bg-emerald-700 text-emerald-50',
    dot: 'bg-emerald-500',
    name: 'Verde',
  },
  purple: {
    fill: '#7e22ce',
    fillDark: '#4c1d95',
    stroke: '#f3e8ff',
    text: '#ffffff',
    badge: 'bg-purple-700 text-purple-50',
    dot: 'bg-purple-500',
    name: 'Viola',
  },
  cyan: {
    fill: '#0e7490',
    fillDark: '#164e63',
    stroke: '#cffafe',
    text: '#ffffff',
    badge: 'bg-cyan-700 text-cyan-50',
    dot: 'bg-cyan-400',
    name: 'Azzurro',
  },
};

interface RisikoMapBoardProps {
  territories: Record<string, TerritoryState>;
  players: TablePlayer[];
  currentPlayerId: string;
  isInteractive: boolean;
  phaseLabel: string;
  selectedSourceId: string | null;
  selectedTargetId: string | null;
  validTargets: Set<string>;
  eligibleSources: Set<string>;
  highlightContinent?: ContinentId | null;
  lastBattleIds?: { fromId: string; toId: string } | null;
  onTerritoryClick: (tDef: TerritoryDef) => void;
  actionOverlaySlot?: React.ReactNode;
}

const ZOOM_STEPS = [1, 1.35, 1.75];

function buildCurvedPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const bend = Math.min(34, dist * 0.16);
  const mx = (x1 + x2) / 2 - (dy / dist) * bend;
  const my = (y1 + y2) / 2 + (dx / dist) * bend;
  return `M ${x1} ${y1} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2} ${y2}`;
}

export const RisikoMapBoard: React.FC<RisikoMapBoardProps> = ({
  territories,
  players,
  isInteractive,
  selectedSourceId,
  selectedTargetId,
  validTargets,
  eligibleSources,
  lastBattleIds,
  onTerritoryClick,
  actionOverlaySlot,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tappedInspectId, setTappedInspectId] = useState<string | null>(null);
  const [zoomIdx, setZoomIdx] = useState<number>(0);
  const [mobileFitScreen, setMobileFitScreen] = useState<boolean>(false);
  const [focusedContinent, setFocusedContinent] = useState<ContinentId | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const zoomLevel = ZOOM_STEPS[zoomIdx] ?? 1;

  const playerMap = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p])),
    [players]
  );

  // Detect full continent ownership so players can immediately spot active continent bonuses
  const continentOwners = useMemo(() => {
    const owners: Partial<Record<ContinentId, PlayerColor>> = {};
    CONTINENT_ORDER.forEach((cId) => {
      const cTerrs = TERRITORIES.filter((t) => t.continent === cId);
      if (cTerrs.length === 0) return;
      const firstOwner = territories[cTerrs[0].id]?.ownerId;
      if (!firstOwner) return;
      if (cTerrs.every((t) => territories[t.id]?.ownerId === firstOwner)) {
        const p = playerMap[firstOwner];
        if (p) owners[cId] = p.color;
      }
    });
    return owners;
  }, [territories, playerMap]);

  const inspectedId = hoveredId || selectedTargetId || selectedSourceId || tappedInspectId;
  const inspectedDef = inspectedId ? TERRITORY_MAP[inspectedId] : null;
  const inspectedState = inspectedId ? territories[inspectedId] : null;
  const inspectedOwner = inspectedState ? playerMap[inspectedState.ownerId] : null;

  const selectedSourceDef = selectedSourceId ? TERRITORY_MAP[selectedSourceId] : null;
  const selectedTargetDef = selectedTargetId ? TERRITORY_MAP[selectedTargetId] : null;

  // Dynamic neighbor edges for the active/hovered/tapped territory so borders stay crystal clear without cluttering the map
  const activeNeighborEdges = useMemo(() => {
    const focusId = selectedSourceId || hoveredId || tappedInspectId;
    if (!focusId) return [];
    const src = TERRITORY_MAP[focusId];
    if (!src) return [];
    return src.neighbors
      .map((nId) => TERRITORY_MAP[nId])
      .filter((n): n is TerritoryDef => Boolean(n))
      .filter((n) => Math.abs(src.x - n.x) < 620)
      .map((n) => ({
        from: src,
        to: n,
        isValidTarget: validTargets.has(n.id),
      }));
  }, [selectedSourceId, hoveredId, tappedInspectId, validTargets]);

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-50 bg-[#120e0a]/98 p-2.5 sm:p-4 flex flex-col gap-2 overflow-hidden'
          : 'space-y-1.5 sm:space-y-2'
      }
    >
      {/* Map Controls Strip: 1-row horizontal scroll on mobile + Fullscreen Expand toggle */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 px-0.5 shrink-0">
        <div className="flex items-center gap-1 text-[11px] overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
          <span className="hidden sm:inline text-stone-400 font-medium mr-0.5 shrink-0">Continenti:</span>
          {CONTINENT_ORDER.map((cId) => {
            const c = CONTINENTS[cId];
            const active = focusedContinent === cId;
            const ownerColor = continentOwners[cId];
            return (
              <button
                key={cId}
                type="button"
                onClick={() => setFocusedContinent(active ? null : cId)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md border text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-stone-950 border-amber-300 font-semibold'
                    : 'bg-[#1a1510] border-stone-700/80 text-stone-300 hover:border-amber-500/60'
                }`}
              >
                {ownerColor && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ring-1 ring-black/40 ${ARMY_COLOR_TOKENS[ownerColor].dot}`}
                    title={`Controllato da ${ARMY_COLOR_TOKENS[ownerColor].name}`}
                  />
                )}
                <span>{c.name}</span>
                <span className="font-mono-num opacity-85">+{c.bonus}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-0.5 bg-[#14100d] border border-stone-800 rounded-lg p-0.5 shrink-0">
          {/* Mobile 1-tap Whole-World Panoramic Fit vs Tactical Pan toggle */}
          <button
            type="button"
            onClick={() => {
              setMobileFitScreen((v) => !v);
              setZoomIdx(0);
            }}
            className={`sm:hidden px-2 h-8 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              mobileFitScreen
                ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                : 'text-stone-300 hover:text-amber-300'
            }`}
            title="Alterna vista panoramica completa o zoom scorrevole"
          >
            {mobileFitScreen ? 'Zoom' : 'Intera'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileFitScreen(false);
              setZoomIdx((i) => Math.max(0, i - 1));
            }}
            disabled={!mobileFitScreen && zoomIdx <= 0}
            className="hidden sm:flex w-7 h-7 items-center justify-center rounded text-stone-300 hover:text-amber-300 disabled:opacity-35 cursor-pointer"
            aria-label="Riduci zoom mappa"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="hidden sm:inline px-1 text-[11px] font-mono-num text-stone-300">
            {Math.round(zoomLevel * 100)}%
          </span>
          <button
            type="button"
            onClick={() => {
              setMobileFitScreen(false);
              setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
            }}
            disabled={zoomIdx >= ZOOM_STEPS.length - 1}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded text-stone-300 hover:text-amber-300 disabled:opacity-35 cursor-pointer"
            aria-label="Ingrandisci mappa"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {zoomIdx > 0 && (
            <button
              type="button"
              onClick={() => setZoomIdx(0)}
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded text-stone-400 hover:text-amber-300 cursor-pointer"
              aria-label="Ripristina zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className={`px-2 h-8 sm:h-7 flex items-center justify-center gap-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
              isExpanded
                ? 'bg-amber-500 text-stone-950'
                : 'text-amber-300 hover:bg-stone-800'
            }`}
            aria-label={isExpanded ? 'Riduci mappa' : 'Espandi mappa a schermo intero'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden xs:inline">{isExpanded ? 'Chiudi' : 'Espandi'}</span>
          </button>
        </div>
      </div>

      {/* Live Tactical Controls when Map is Expanded Fullscreen */}
      {isExpanded && actionOverlaySlot && (
        <div className="shrink-0">{actionOverlaySlot}</div>
      )}

      {/* Illustrated High-Res Vintage Parchment World Map */}
      <div
        className={`relative w-full overflow-auto touch-pan-scroll rounded-xl border-2 border-[#72512c] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85)] bg-[#e8d8b5] ${
          isExpanded ? 'flex-1 min-h-0' : 'max-h-[58vh] sm:max-h-none'
        }`}
      >
        <div
          style={{
            width: mobileFitScreen ? '100%' : `${Math.round(zoomLevel * 100)}%`,
            minWidth: mobileFitScreen
              ? '100%'
              : isExpanded
              ? zoomIdx === 0
                ? '860px'
                : `${Math.round(zoomLevel * 1040)}px`
              : zoomIdx === 0
              ? '680px'
              : `${Math.round(zoomLevel * 860)}px`,
          }}
        >
          <svg
            viewBox="0 0 1200 675"
            className="w-full h-auto block select-none touch-manipulation"
            role="img"
            aria-label="Plancia Cartografica Mondiale Illustrata WarWorld a 42 territori e 6 continenti"
          >
            <defs>
              {/* Soft shadow for military army medallions */}
              <filter id="risikoTokenShadow" x="-30%" y="-30%" width="160%" height="170%">
                <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" floodColor="#180e05" floodOpacity="0.62" />
              </filter>

              {/* Soft parchment glow for active continent focus */}
              <filter id="continentHaloBlur" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="10" />
              </filter>

              {/* Medallion specular highlight */}
              <radialGradient id="medallionSheen" cx="35%" cy="28%" r="65%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#ffffff" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
              </radialGradient>

              {/* Arrowhead for active attack / maneuver */}
              <marker
                id="risikoAttackArrow"
                viewBox="0 0 12 12"
                refX="8.5"
                refY="6"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 11 6 L 0 11 L 2.5 6 z" fill="#b91c1c" />
              </marker>
            </defs>

            {/* Fallback warm parchment backdrop */}
            <rect x="0" y="0" width="1200" height="675" fill="#ead8b1" />

            {/* High-Resolution Illustrated Antique Parchment World Map Artwork */}
            <image
              href={risikoParchmentMap}
              x="0"
              y="0"
              width="1200"
              height="675"
              preserveAspectRatio="xMidYMid slice"
            />

            {/* Subtle warm vignette along the outer edge to unify with dark walnut table */}
            <rect
              x="0"
              y="0"
              width="1200"
              height="675"
              fill="none"
              stroke="#3d2712"
              strokeOpacity="0.35"
              strokeWidth="12"
              pointerEvents="none"
            />

            {/* Permanent Maritime Crossing Routes (Subtle Antique Sepia Dashed Arcs) */}
            <g pointerEvents="none">
              {SEA_ROUTES.map((route, idx) => {
                const a = TERRITORY_MAP[route.from];
                const b = TERRITORY_MAP[route.to];
                if (!a || !b) return null;

                const isHighlightedRoute =
                  (selectedSourceId === route.from && selectedTargetId === route.to) ||
                  (selectedSourceId === route.to && selectedTargetId === route.from);

                if (route.wrap) {
                  // Stretto di Bering (Alaska <-> Kamchatka)
                  return (
                    <g key={`sea-${idx}`}>
                      <line
                        x1={a.x - 18}
                        y1={a.y}
                        x2="18"
                        y2={a.y}
                        stroke={isHighlightedRoute ? '#b91c1c' : '#5c3c1b'}
                        strokeOpacity={isHighlightedRoute ? 0.95 : 0.72}
                        strokeWidth={isHighlightedRoute ? '3.4' : '2'}
                        strokeDasharray="5 4"
                      />
                      <line
                        x1={b.x + 18}
                        y1={b.y}
                        x2="1182"
                        y2={b.y}
                        stroke={isHighlightedRoute ? '#b91c1c' : '#5c3c1b'}
                        strokeOpacity={isHighlightedRoute ? 0.95 : 0.72}
                        strokeWidth={isHighlightedRoute ? '3.4' : '2'}
                        strokeDasharray="5 4"
                      />
                      <text
                        x="22"
                        y={a.y - 9}
                        fill="#3b230c"
                        stroke="#f6ebd0"
                        strokeWidth="3"
                        paintOrder="stroke"
                        fontSize="9"
                        fontWeight="800"
                      >
                        ← Kamchatka
                      </text>
                      <text
                        x="1178"
                        y={b.y - 9}
                        textAnchor="end"
                        fill="#3b230c"
                        stroke="#f6ebd0"
                        strokeWidth="3"
                        paintOrder="stroke"
                        fontSize="9"
                        fontWeight="800"
                      >
                        Alaska →
                      </text>
                    </g>
                  );
                }

                return (
                  <path
                    key={`sea-${idx}`}
                    d={buildCurvedPath(a.x, a.y, b.x, b.y)}
                    fill="none"
                    stroke={isHighlightedRoute ? '#b91c1c' : '#5e401f'}
                    strokeOpacity={isHighlightedRoute ? 0.95 : 0.44}
                    strokeWidth={isHighlightedRoute ? '3.2' : '1.45'}
                    strokeDasharray="4 4"
                  />
                );
              })}
            </g>

            {/* Dynamic Tactical Border Lines for Hovered / Selected Territory */}
            {activeNeighborEdges.length > 0 && (
              <g pointerEvents="none">
                {activeNeighborEdges.map(({ from, to, isValidTarget }) => (
                  <path
                    key={`edge-${from.id}-${to.id}`}
                    d={buildCurvedPath(from.x, from.y, to.x, to.y)}
                    fill="none"
                    stroke={isValidTarget ? '#dc2626' : '#854d0e'}
                    strokeOpacity={isValidTarget ? 0.85 : 0.52}
                    strokeWidth={isValidTarget ? '2.6' : '1.7'}
                    strokeDasharray={isValidTarget ? '6 3.5' : '3 3'}
                  />
                ))}
              </g>
            )}

            {/* Soft Radiant Focus Halos when filtering a specific Continent */}
            {focusedContinent && (
              <g pointerEvents="none" filter="url(#continentHaloBlur)">
                {TERRITORIES.filter((t) => t.continent === focusedContinent).map((t) => (
                  <circle
                    key={`halo-${t.id}`}
                    cx={t.x}
                    cy={t.y}
                    r="26"
                    fill={CONTINENTS[focusedContinent].fill}
                    fillOpacity="0.6"
                  />
                ))}
              </g>
            )}

            {/* Active Attack / Maneuver Curved Tactical Arrow */}
            {selectedSourceDef &&
              selectedTargetDef &&
              Math.abs(selectedSourceDef.x - selectedTargetDef.x) < 620 && (
                <path
                  d={buildCurvedPath(
                    selectedSourceDef.x,
                    selectedSourceDef.y,
                    selectedTargetDef.x,
                    selectedTargetDef.y
                  )}
                  fill="none"
                  stroke="#b91c1c"
                  strokeWidth="3.8"
                  strokeDasharray="8 4"
                  markerEnd="url(#risikoAttackArrow)"
                  pointerEvents="none"
                />
              )}

            {/* 42 Interactive Territory Army Medallions + Antique Ink Labels */}
            <g>
              {TERRITORIES.map((tDef) => {
                const st = territories[tDef.id];
                const owner = st ? playerMap[st.ownerId] : null;
                const tokenStyle = ARMY_COLOR_TOKENS[owner?.color || 'amber'];
                const isHovered = hoveredId === tDef.id;
                const isSource = selectedSourceId === tDef.id;
                const isTarget = selectedTargetId === tDef.id;
                const isValidTarget = validTargets.has(tDef.id);
                const isEligible = eligibleSources.has(tDef.id);
                const isDimmedByFilter =
                  focusedContinent !== null && focusedContinent !== tDef.continent;
                const isLastBattle =
                  lastBattleIds &&
                  (lastBattleIds.fromId === tDef.id || lastBattleIds.toId === tDef.id);

                const scale = isSource || isTarget ? 1.16 : isHovered && isInteractive ? 1.09 : 1;

                return (
                  <g
                    key={`node-${tDef.id}`}
                    transform={`translate(${tDef.x}, ${tDef.y})`}
                    onClick={() => {
                      setTappedInspectId(tDef.id);
                      if (isInteractive) onTerritoryClick(tDef);
                    }}
                    onMouseEnter={() => setHoveredId(tDef.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === tDef.id ? null : prev))}
                    className="cursor-pointer"
                    opacity={isDimmedByFilter ? 0.34 : 1}
                  >
                    {/* Generous invisible smartphone tap target */}
                    <circle cx="0" cy="0" r="27" fill="transparent" />

                    {/* Eligible territory subtle brass ring during active player's turn */}
                    {isInteractive && isEligible && !isSource && !isTarget && (
                      <circle
                        cx="0"
                        cy="0"
                        r="18.5"
                        fill="none"
                        stroke="#f59e0b"
                        strokeOpacity="0.72"
                        strokeWidth="1.8"
                      />
                    )}

                    {/* Last combat marker */}
                    {isLastBattle && !isSource && !isTarget && (
                      <circle
                        cx="0"
                        cy="0"
                        r="20"
                        fill="none"
                        stroke="#92400e"
                        strokeOpacity="0.7"
                        strokeWidth="1.8"
                        strokeDasharray="3 2.5"
                      />
                    )}

                    {/* Active source / target / valid target tactical ring */}
                    {(isSource || isTarget || isValidTarget) && (
                      <circle
                        cx="0"
                        cy="0"
                        r={isSource || isTarget ? 22 : 20}
                        fill={isTarget ? '#dc2626' : isSource ? '#f59e0b' : '#b91c1c'}
                        fillOpacity={isSource || isTarget ? '0.22' : '0.12'}
                        stroke={isTarget ? '#dc2626' : isSource ? '#d97706' : '#b91c1c'}
                        strokeWidth={isSource || isTarget ? '3.2' : '2.2'}
                        strokeDasharray={isValidTarget && !isTarget ? '4 2.5' : undefined}
                      />
                    )}

                    {/* 3D Shaded Brass-Rimmed Army Medallion */}
                    <g
                      transform={`scale(${scale})`}
                      filter="url(#risikoTokenShadow)"
                      style={{ transition: 'transform 140ms ease-out' }}
                    >
                      {/* Outer antique brass bezel */}
                      <circle r="15.5" fill="#442b12" stroke="#f5e3ba" strokeWidth="1.6" />
                      {/* Inner colored army disc */}
                      <circle r="13.5" fill={tokenStyle.fill} />
                      {/* Specular 3D lighting overlay */}
                      <circle r="13.5" fill="url(#medallionSheen)" />

                      {/* Miniature vintage tank silhouette */}
                      <path
                        d="M -5.8 -4.8 L -3.6 -7.2 L 2 -7.2 L 3 -5.6 L 7 -5.6 L 7 -4.4 L 3.4 -4.4 L 5.2 -2.2 L -6.2 -2.2 Z"
                        fill={tokenStyle.text}
                        fillOpacity="0.92"
                      />

                      {/* Bold tabular army count */}
                      <text
                        x="0"
                        y="9.2"
                        textAnchor="middle"
                        fill={tokenStyle.text}
                        fontSize="12"
                        fontWeight="800"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {st?.armies ?? 0}
                      </text>
                    </g>

                    {/* Crisp Sepia Territory Nameplate with Warm Parchment Halo */}
                    <text
                      x={tDef.labelDx ?? 0}
                      y={(tDef.labelDy ?? 0) + 26}
                      textAnchor="middle"
                      fill="#231407"
                      stroke="#f6ebd2"
                      strokeWidth="3.8"
                      paintOrder="stroke"
                      strokeLinejoin="round"
                      fontSize="9.8"
                      fontWeight="800"
                      letterSpacing="0.1"
                      style={{ fontFamily: 'var(--font-sans)' }}
                    >
                      {tDef.shortName}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>

      {/* Territory Inspector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-[#14100d] border border-stone-800 text-xs min-h-[38px]">
        {inspectedDef && inspectedState ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-stone-200">
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <strong className="font-display text-stone-100">{inspectedDef.name}</strong>
              <span className="text-stone-600" aria-hidden="true">·</span>
              <span className="text-stone-400">
                {CONTINENTS[inspectedDef.continent].name} (+{CONTINENTS[inspectedDef.continent].bonus})
              </span>
              <span className="text-stone-600" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    ARMY_COLOR_TOKENS[inspectedOwner?.color || 'amber'].dot
                  }`}
                />
                <span>{inspectedOwner?.name || 'Libero'}</span>
              </span>
              <span className="text-stone-600" aria-hidden="true">·</span>
              <span className="font-mono-num font-bold text-amber-300">
                {inspectedState.armies} {inspectedState.armies === 1 ? 'armata' : 'armate'}
              </span>
            </div>
            <div className="text-[11px] text-stone-400 truncate max-w-full sm:max-w-[440px]">
              Confina con:{' '}
              <span className="text-stone-300">
                {inspectedDef.neighbors.map((n) => TERRITORY_MAP[n]?.shortName || n).join(', ')}
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2 text-stone-400">
            <Compass className="w-3.5 h-3.5 text-amber-500/70 shrink-0" />
            <span>Tocca o scorri la mappa illustrata per ispezionare confini, rotte navali e presidi.</span>
          </div>
        )}
      </div>
    </div>
  );
};
