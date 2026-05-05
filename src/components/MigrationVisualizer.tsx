import { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import * as d3 from 'd3';
import { feature } from 'topojson-client';
import { collection, onSnapshot, query, orderBy, getDocs, writeBatch, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

import { Canvas } from '@react-three/fiber';
import HongKongScene from './HongKongScene';
import { ChevronLeft, MapPin, Users, MessageCircle, Eye, EyeOff, Trash2 } from 'lucide-react';

interface Memory {
  id: string;
  hometown: string;
  object: string;
  memoryType: string;
  urbanExperience: string;
  feeling: string;
  coordinates: { lat: number; lng: number };
  createdAt: any;
}

interface VisualizationData {
  hometown: string;
  object: string;
  memoryType: string;
  urbanExperience: string;
  feeling: string;
}

interface MigrationVisualizerProps {
  data: VisualizationData;
  originCoords: [number, number];
  onBack: () => void;
}

const MEMORY_COLORS: Record<string, string> = {
  'Food / Taste': '#FFB800',
  'Nature / Weather': '#D6E04B',
  'Street / Architecture': '#C89B2B',
  'Family / Interior': '#F3D77A',
  'Sound / Smell': '#C7D93A',
};

const HK_COORDS: [number, number] = [114.1694, 22.3193];

export default function MigrationVisualizer({ data, originCoords, onBack }: MigrationVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [mapFeatures, setMapFeatures] = useState<any>(null);
  const [viewMode, setViewMode] = useState<'global' | 'hk_map'>('global');
  const [hkFeatures, setHkFeatures] = useState<any>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 });
  const [memories, setMemories] = useState<Memory[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [showUI, setShowUI] = useState(true);
  const [isClearing, setIsClearing] = useState(false);

  // New HK Layer states
  const [hoveredNode, setHoveredNode] = useState<any>(null);

  const width = 1200;
  const height = 800;

  // Q4/Q5 Colors and Icons
  const ATMOSPHERE_COLORS: Record<string, string> = {
    'Neon lights': '#00F0FF',
    'Crowds': '#FF3D00',
    'High-rise view': '#F5C26B',
    'Food': '#FFD600',
    'Sounds & smells': '#00E676',
  };

  const FEELING_STYLES: Record<string, string> = {
    'Compression': 'rect', // Sharp, tight
    'Detachment': 'circle-outline', // Hollow, distant
    'Adaptation': 'hex', // Structured
    'Flux': 'blob', // Fluid
    'Fleeting belonging': 'star', // Bright, point
  };

  const clearAllData = async () => {
    if (isClearing) return;
    
    setIsClearing(true);
    try {
      const q = query(collection(db, 'memories'));
      const snapshot = await getDocs(q);
      
      if (snapshot.empty) {
        setIsClearing(false);
        return;
      }

      const batch = writeBatch(db);
      snapshot.docs.forEach((d) => {
        batch.delete(d.ref);
      });
      await batch.commit();
      // onSnapshot will handle the UI update
    } catch (error) {
      console.error("Clear data error:", error);
      // Fallback: try individual deletions if batch fails
      try {
        const q = query(collection(db, 'memories'));
        const snapshot = await getDocs(q);
        for (const d of snapshot.docs) {
          await deleteDoc(d.ref);
        }
      } catch (innerError) {
        console.error("Individual delete failed:", innerError);
      }
    } finally {
      setIsClearing(false);
    }
  };

  const handleTypeClick = (type: string) => {
    setSelectedType(selectedType === type ? null : type);
  };

  // Real-time listener for memories
  useEffect(() => {
    const q = query(collection(db, 'memories'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Memory));
      setMemories(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'memories');
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!mapFeatures) {
      d3.json('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json')
        .then((worldData: any) => {
          setMapFeatures(feature(worldData, worldData.objects.countries));
          if (viewMode === 'global') setTimeout(() => setIsLoaded(true), 1200);
        });
    }
  }, []);

  useEffect(() => {
    if (!hkFeatures) {
      // Replaced with a verified working HK Districts GeoJSON source
      fetch('https://raw.githubusercontent.com/indatavis/hong-kong-districts-geojson/master/hong-kong-districts.json')
        .then(res => {
          if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
          return res.json();
        })
        .then((data: any) => {
          setHkFeatures(data);
        })
        .catch(err => {
          console.error("Failed to load HK map:", err);
          // Fallback to avoid complete failure
          setHkFeatures({ type: 'FeatureCollection', features: [] });
        });
    }
  }, [hkFeatures]);

  useEffect(() => {
    const svgElement = svgRef.current;
    if (!svgElement) return;

    const svg = d3.select(svgElement);
    const zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent(viewMode === 'global' ? [1, 8] : [0.5, 4])
      .on('zoom', (event) => {
        setTransform(event.transform);
      });

    svg.call(zoomBehavior);
  }, [viewMode]);

  const projection = useMemo(() => {
    const proj = d3.geoMercator()
      .translate([width / 2, height / 2])
      .precision(0.1);

    if (viewMode === 'hk_map') {
      proj.center(HK_COORDS)
          .scale(80000); // Increased scale to cover main area
    } else {
       proj.center(HK_COORDS)
           .scale(280); 
    }
    return proj;
  }, [viewMode]);

  const pathGenerator = d3.geoPath().projection(projection);

  // Group memories by hometown for path aggregation
  const regionStats = useMemo(() => {
    const stats: Record<string, {
      count: number;
      coords: [number, number];
      memories: Memory[];
      typeCounts: Record<string, number>;
      primaryType: string;
    }> = {};

    memories.forEach(m => {
      if (!stats[m.hometown]) {
        stats[m.hometown] = {
          count: 0,
          coords: [m.coordinates.lng, m.coordinates.lat],
          memories: [],
          typeCounts: {},
          primaryType: '',
        };
      }
      stats[m.hometown].count++;
      stats[m.hometown].memories.push(m);
      stats[m.hometown].typeCounts[m.memoryType] = (stats[m.hometown].typeCounts[m.memoryType] || 0) + 1;
    });

    Object.keys(stats).forEach(h => {
      let max = 0;
      let primary = '';
      Object.entries(stats[h].typeCounts).forEach(([type, count]) => {
        if (count > max) {
          max = count;
          primary = type;
        }
      });
      stats[h].primaryType = primary;
    });

    return stats;
  }, [memories]);

  const topRegions = useMemo(() => {
    return Object.entries(regionStats)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10);
  }, [regionStats]);

  const latestMemory = memories[0] ? `${memories[0].object} (${memories[0].feeling})` : 'No archive data yet';
  const totalMemories = memories.length;
  const uniqueOrigins = Object.keys(regionStats).length;

  const mostCommonType = useMemo(() => {
    const counts: Record<string, number> = {};
    memories.forEach(m => counts[m.memoryType] = (counts[m.memoryType] || 0) + 1);
    return Object.entries(counts).sort((a,b) => b[1] - a[1])[0]?.[0] || 'N/A';
  }, [memories]);

  const hkStats = useMemo(() => {
    const q4Counts: Record<string, number> = {};
    const q5Counts: Record<string, number> = {};
    
    memories.forEach(m => {
      q4Counts[m.urbanExperience] = (q4Counts[m.urbanExperience] || 0) + 1;
      q5Counts[m.feeling] = (q5Counts[m.feeling] || 0) + 1;
    });

    const total = memories.length || 1;
    return {
      q4: Object.entries(q4Counts).map(([label, count]) => ({ label, count, percent: (count/total)*100 })),
      q5: Object.entries(q5Counts).map(([label, count]) => ({ label, count, percent: (count/total)*100 })),
      total
    };
  }, [memories]);

  // Generate aggregate nodes for HK Map
  const hkNodes = useMemo(() => {
    // We group by Q4 + Q5 to create interesting nodes
    const clusters: Record<string, { count: number; q4: string; q5: string; memories: Memory[] }> = {};
    memories.forEach(m => {
      const key = `${m.urbanExperience}-${m.feeling}`;
      if (!clusters[key]) {
        clusters[key] = { count: 0, q4: m.urbanExperience, q5: m.feeling, memories: [] };
      }
      clusters[key].count++;
      clusters[key].memories.push(m);
    });

    // Positions for HK hubs (approximate for visualization)
    const hubs: [number, number][] = [
      [114.17, 22.30], // Tsim Sha Tsui
      [114.15, 22.28], // Central
      [114.20, 22.33], // Mong Kok
      [114.11, 22.37], // Tsuen Wan
      [114.18, 22.44], // Tai Po
      [114.22, 22.31], // Kwun Tong
      [113.98, 22.39], // Tuen Mun
      [114.04, 22.32], // Lantau / Airport area (offset)
    ];

    return Object.values(clusters).map((c, i) => {
      const hub = hubs[i % hubs.length];
      // Add slight jitter
      const coords: [number, number] = [hub[0] + (Math.random() - 0.5) * 0.05, hub[1] + (Math.random() - 0.5) * 0.05];
      return { ...c, coords, point: projection(coords) };
    });
  }, [memories, projection]);

  const targetPoint = projection(HK_COORDS) || [0, 0];

  const continents = [
    { name: 'ASIA', coords: [100, 34] as [number, number] },
    { name: 'EUROPE', coords: [15, 50] as [number, number] },
    { name: 'AFRICA', coords: [20, 10] as [number, number] },
    { name: 'N. AMERICA', coords: [-100, 45] as [number, number] },
    { name: 'S. AMERICA', coords: [-60, -20] as [number, number] },
    { name: 'OCEANIA', coords: [135, -25] as [number, number] }
  ];

  return (
    <div ref={containerRef} className="relative h-screen w-full bg-[#020202] overflow-hidden text-white selection:none">
      
      {/* 0. Top Navigation (Clean) */}
      <nav className={`absolute top-0 left-0 right-0 z-[150] flex items-center justify-center py-10 pointer-events-none transition-opacity duration-1000 ${showUI ? 'opacity-100' : 'opacity-0'}`}>
        <h2 className="font-serif text-3xl tracking-[0.4em] font-light italic text-readable glow-text-gold pointer-events-auto cursor-pointer select-none" onClick={onBack}>
          Here & There
        </h2>
      </nav>

      {/* 1. Global/HK Statistics (Top Left) */}
      <div className={`absolute top-10 left-12 z-[130] space-y-6 pointer-events-none transition-opacity duration-1000 ${showUI ? 'opacity-100' : 'opacity-0'}`}>
        <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-6"
        >
            <div className="flex items-center space-x-3">
                <div className="w-2 h-2 rounded-full bg-gold animate-pulse shadow-[0_0_10px_rgba(245,194,107,0.8)]" />
                <h1 className="font-serif italic text-2xl text-readable tracking-wide">
                  {viewMode === 'global' ? 'Migration Archive' : 'Hong Kong Resonance'}
                </h1>
            </div>
            
            <div className="grid grid-cols-2 gap-x-10 gap-y-6 glass-card p-8 rounded-2xl pointer-events-auto min-w-[320px]">
                {viewMode === 'global' ? (
                  <>
                    <div className="space-y-1">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Collected Memories</p>
                        <p className="text-3xl font-light text-readable font-mono">{totalMemories}</p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Places of Origin</p>
                        <p className="text-3xl font-light text-readable font-mono">{uniqueOrigins}</p>
                    </div>
                    <div className="col-span-2 space-y-1 pt-4 border-t border-gold/10">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Dominant Type</p>
                        <p className="text-sm font-medium text-readable tracking-wide">{mostCommonType}</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Atmosphere High</p>
                        <p className="text-xl font-light text-readable font-serif italic">{hkStats.q4.sort((a,b)=>b.count-a.count)[0]?.label || '...'}</p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Core Feeling</p>
                        <p className="text-xl font-light text-readable font-serif italic">{hkStats.q5.sort((a,b)=>b.count-a.count)[0]?.label || '...'}</p>
                    </div>
                    <div className="col-span-2 space-y-1 pt-4 border-t border-gold/10">
                        <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Archive Depth</p>
                        <p className="text-sm font-medium text-readable tracking-wide">{hkStats.total} entries within the territory</p>
                    </div>
                  </>
                )}
                <div className="col-span-2 space-y-1 pt-4 border-t border-gold/10">
                    <p className="text-[8px] uppercase tracking-[0.3em] text-gold/50 font-bold">Latest Addition</p>
                    <p className="text-[11px] italic font-serif text-readable opacity-70 line-clamp-1 leading-relaxed">
                        "{latestMemory}"
                    </p>
                </div>
            </div>
        </motion.div>
      </div>

      {/* 2. Layer Sidebar (Right) */}
      <div className={`absolute top-24 right-10 bottom-24 w-80 z-[130] flex flex-col pointer-events-none transition-opacity duration-1000 ${showUI ? 'opacity-100' : 'opacity-0'}`}>
        <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex-1 glass-card rounded-2xl p-8 flex flex-col space-y-8 pointer-events-auto overflow-hidden shadow-2xl"
        >
            {viewMode === 'global' ? (
              <div className="flex flex-col h-full">
                <div className="flex items-center justify-between border-b border-gold/10 pb-6">
                    <h2 className="text-[10px] uppercase tracking-[0.4em] text-readable font-bold">Top Regions</h2>
                    <Users className="w-4 h-4 text-gold/40" />
                </div>

                <div className="flex-1 overflow-y-auto space-y-8 pr-2 custom-scrollbar mt-6">
                    {topRegions.map(([name, stats]) => (
                        <div 
                            key={name}
                            onClick={() => setSelectedRegion(name)}
                            onMouseEnter={() => setHoveredRegion(name)}
                            onMouseLeave={() => setHoveredRegion(null)}
                            className={`group cursor-pointer transition-all duration-300 ${hoveredRegion === name || selectedRegion === name ? 'scale-105 opacity-100' : (hoveredRegion || selectedRegion) ? 'opacity-30' : 'opacity-70'}`}
                        >
                            <div className="flex items-end justify-between mb-2">
                                <span className="text-sm text-readable font-medium tracking-wide">{name}</span>
                                <span className="text-[10px] font-mono text-gold/60">{stats.count} ppl</span>
                            </div>
                            <div className="h-2 w-full flex rounded-full overflow-hidden bg-gold/5 shadow-inner">
                                {Object.entries(stats.typeCounts).map(([type, count]) => (
                                    <div 
                                        key={type}
                                        style={{ 
                                            width: `${(count / stats.count) * 100}%`,
                                            backgroundColor: MEMORY_COLORS[type] || '#fff'
                                        }}
                                        className="h-full transition-all duration-500 hover:opacity-100 opacity-60"
                                        onClick={(e) => { e.stopPropagation(); handleTypeClick(type); }}
                                        title={type}
                                    />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="pt-6 border-t border-gold/10 space-y-4">
                    <p className="text-[8px] uppercase tracking-[0.2em] text-gold/40 font-bold">Legend • Click to Filter</p>
                    <div className="grid grid-cols-1 gap-3">
                        {Object.entries(MEMORY_COLORS).map(([type, color]) => (
                            <div 
                                key={type} 
                                onClick={(e) => { e.stopPropagation(); handleTypeClick(type); }}
                                className={`flex items-center space-x-3 cursor-pointer transition-all ${selectedType === type ? 'opacity-100 scale-105' : selectedType === null ? 'opacity-50 hover:opacity-100' : 'opacity-10 hover:opacity-30'}`}
                            >
                                <div className="w-2 h-2 rounded-full shadow-[0_0_5px_currentColor]" style={{ backgroundColor: color }} />
                                <span className="text-[9px] text-readable/80 tracking-widest uppercase font-medium">{type}</span>
                            </div>
                        ))}
                    </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col h-full">
                <div className="flex items-center justify-between border-b border-gold/10 pb-6">
                    <h2 className="text-[10px] uppercase tracking-[0.4em] text-readable font-bold">Atmosphere (Q4)</h2>
                    <MapPin className="w-4 h-4 text-gold/40" />
                </div>
                
                <div className="flex-1 space-y-8 mt-6">
                   <div className="space-y-4">
                      {hkStats.q4.map(q => (
                        <div key={q.label} className="space-y-1.5">
                           <div className="flex items-center justify-between text-[10px] uppercase tracking-widest">
                              <span className="text-white/60">{q.label}</span>
                              <span className="text-gold/60 font-mono">{Math.round(q.percent)}%</span>
                           </div>
                           <div className="h-1.5 w-full bg-gold/5 rounded-full overflow-hidden">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${q.percent}%` }}
                                style={{ backgroundColor: ATMOSPHERE_COLORS[q.label] || '#F5C26B' }}
                                className="h-full shadow-[0_0_10px_currentColor]"
                              />
                           </div>
                        </div>
                      ))}
                   </div>
                   
                   <div className="pt-8 border-t border-gold/10 space-y-6">
                      <h2 className="text-[10px] uppercase tracking-[0.4em] text-readable font-bold">Spatial State (Q5)</h2>
                      <div className="grid grid-cols-1 gap-4">
                         {hkStats.q5.map(q => (
                           <div key={q.label} className="flex items-center justify-between border-b border-gold/5 pb-2">
                              <span className="text-[11px] text-white/50">{q.label}</span>
                              <span className="text-xs font-mono text-gold">{q.count}</span>
                           </div>
                         ))}
                      </div>
                   </div>
                </div>
              </div>
            )}

            <button 
                onClick={onBack}
                className="w-full py-4 bg-gold/5 hover:bg-gold/10 border border-gold/10 hover:border-gold/30 rounded-xl text-[10px] uppercase tracking-[0.5em] text-gold hover:text-readable transition-all font-bold mt-4 shrink-0"
            >
                Back To Form
            </button>
        </motion.div>
      </div>

      {/* 3. Map Control (Bottom Left) + View Switcher */}
      <div className={`absolute bottom-10 left-12 z-[130] pointer-events-none transition-opacity duration-1000 ${showUI ? 'opacity-100' : 'opacity-0'}`}>
        <div className="flex flex-col space-y-6">
            <div className="flex bg-black/60 backdrop-blur-3xl border border-gold/20 rounded-full p-1.5 pointer-events-auto">
               {[
                 { id: 'global' as const, label: 'Global Layer' },
                 { id: 'hk_map' as const, label: 'Hong Kong Layer' }
               ].map(view => (
                 <button
                    key={view.id}
                    onClick={() => setViewMode(view.id)}
                    className={`px-6 py-2.5 rounded-full text-[10px] uppercase tracking-[0.3em] font-bold transition-all duration-500 ${viewMode === view.id ? 'bg-gold text-black shadow-[0_0_20px_rgba(245,194,107,0.4)]' : 'text-gold/60 hover:text-gold hover:bg-gold/10'}`}
                 >
                   {view.label}
                 </button>
               ))}
            </div>

            <div className="flex flex-col space-y-4">
                <div className="flex items-center space-x-4">
                    <div className="w-16 h-[1px] bg-gold/30" />
                    <span className="text-[10px] uppercase tracking-[0.5em] text-gold/50 font-medium">Archive Framework v1.0.9</span>
                </div>
            </div>
        </div>
      </div>

      {/* Main visualization stage */}
      <div className="relative h-full w-full">
        <AnimatePresence mode="wait">
          {viewMode === 'hk_map' ? (
            <motion.div 
                key="hk-svg-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full w-full"
            >
                <div className="absolute inset-0 bg-[#020202]">
                    <div className="absolute inset-0 bg-grid-gold opacity-5 pointer-events-none" />
                </div>
                <svg 
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`} 
                    className="h-full w-full touch-none relative z-10"
                    style={{ overflow: 'visible' }}
                >
                    <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
                        {/* Map base: Glowing Golden Outlines and Twinkling Noise */}
                        <g className="hk-map-base">
                            {/* Twinkling Noise Layer for HK */}
                            <g mask="url(#mapMask)">
                                <rect x="-100%" y="-100%" width="300%" height="300%" fill="url(#starPatternLand)" className="animate-sparkle" />
                                <rect x="-100%" y="-100%" width="300%" height="300%" fill="url(#goldGradientEdges)" opacity="0.2" />
                            </g>

                            {hkFeatures?.features.map((f: any, i: number) => (
                                <motion.path
                                    key={`hk-dist-${i}`}
                                    d={pathGenerator(f) || undefined}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 0.4 }}
                                    transition={{ duration: 1.5, delay: i * 0.02 }}
                                    fill="none"
                                    stroke="rgba(245, 194, 107, 0.5)"
                                    strokeWidth={1.5 / transform.k}
                                    className="glow-gold transition-all duration-700"
                                    style={{ 
                                        filter: 'drop-shadow(0 0 8px rgba(245, 194, 107, 0.3))',
                                        strokeOpacity: 0.6
                                    }}
                                />
                            ))}
                        </g>

                        {/* 2. HK Data Nodes (Q4 & Q5) */}
                        <g className="hk-data-nodes">
                            {hkNodes.map((node, i) => {
                                const pt = node.point || [0,0];
                                const color = ATMOSPHERE_COLORS[node.q4] || '#F5C26B';
                                const size = (15 + Math.sqrt(node.count) * 12) / transform.k;
                                const isHovered = hoveredNode === node;

                                return (
                                    <g 
                                        key={`hk-node-${i}`} 
                                        transform={`translate(${pt[0]}, ${pt[1]})`}
                                        onMouseEnter={() => setHoveredNode(node)}
                                        onMouseLeave={() => setHoveredNode(null)}
                                        className="cursor-pointer"
                                    >
                                        {/* Atmosphere Orb (Q4 Color) */}
                                        <motion.circle
                                            r={size}
                                            fill={color}
                                            initial={{ scale: 0, opacity: 0 }}
                                            animate={{ 
                                                scale: isHovered ? 1.2 : 1, 
                                                opacity: isHovered ? 0.9 : 0.6 
                                            }}
                                            className="glow-gold"
                                            style={{ filter: `blur(${8 / transform.k}px) brightness(1.2)` }}
                                        />
                                        
                                        {/* Core Element (Q5 Shape/Style) */}
                                        <motion.circle
                                            r={size * 0.4}
                                            fill="#fff"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: isHovered ? 1 : 0.8 }}
                                            className="mix-blend-overlay"
                                        />

                                        {/* Outer Ring */}
                                        <circle 
                                            r={size * 1.2} 
                                            fill="none" 
                                            stroke={color} 
                                            strokeWidth={0.5 / transform.k} 
                                            strokeDasharray="4,4"
                                            className="opacity-40"
                                        />

                                        {/* Label (if hovered) */}
                                        {isHovered && (
                                            <foreignObject 
                                                x={size * 1.2}
                                                y={-size}
                                                width={200 / transform.k}
                                                height={100 / transform.k}
                                                className="pointer-events-none"
                                            >
                                                <div className="glass-card p-3 rounded-xl border-gold/30 backdrop-blur-md">
                                                    <div className="flex items-center space-x-2 mb-1">
                                                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                                                        <p className="text-[10px] font-bold text-white uppercase tracking-widest">{node.q4}</p>
                                                    </div>
                                                    <p className="text-[9px] text-white/60 italic font-serif mb-2">"{node.q5}"</p>
                                                    <div className="flex justify-between items-center border-t border-white/10 pt-2">
                                                        <span className="text-[8px] text-gold uppercase tracking-tighter">{node.count} entries</span>
                                                        <span className="text-[8px] text-white/30 uppercase tracking-tighter">Loc: {node.coords[0].toFixed(2)}, {node.coords[1].toFixed(2)}</span>
                                                    </div>
                                                </div>
                                            </foreignObject>
                                        )}
                                    </g>
                                );
                            })}
                        </g>
                    </g>
                </svg>
            </motion.div>
          ) : (
            <motion.div 
                key="global-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full w-full"
            >
                <div className="absolute inset-0 bg-grid-gold opacity-10 pointer-events-none" />
                <svg 
                    ref={svgRef}
                    viewBox={`0 0 ${width} ${height}`} 
                    className="h-full w-full touch-none"
                    style={{ overflow: 'visible' }}
                >
                    <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
                        {/* Map base: Glowing Golden Outlines and Flickering Particles */}
                        <g className="map-base">
                            {/* Inner Star Field with Flickering Animation */}
                            <g mask="url(#mapMask)">
                                <rect x="-100%" y="-100%" width="300%" height="300%" fill="url(#starPatternLand)" className="animate-sparkle" />
                                <rect x="-100%" y="-100%" width="300%" height="300%" fill="url(#goldGradientEdges)" opacity="0.3" />
                            </g>
                            
                            {mapFeatures?.features.map((f: any, i: number) => (
                                <path
                                    key={`world-outline-${i}`}
                                    d={pathGenerator(f) || undefined}
                                    stroke="rgba(245, 194, 107, 0.4)"
                                    strokeWidth={1 / transform.k}
                                    fill="none"
                                    className="glow-gold"
                                    style={{ filter: 'drop-shadow(0 0 6px rgba(245, 194, 107, 0.5))' }}
                                />
                            ))}
                        </g>

                        {/* Migration Flows */}
                        <g className="migration-flows">
                            {Object.entries(regionStats).map(([hometown, stats]) => {
                                const originPoint = projection(stats.coords) || [0, 0];
                                const isActive = hoveredRegion === hometown || selectedRegion === hometown;
                                const isDimmed = (hoveredRegion !== null || selectedRegion !== null || selectedType !== null) && 
                                                 !(hoveredRegion === hometown || selectedRegion === hometown || (selectedType !== null && stats.typeCounts[selectedType] > 0));
                                
                                const dx = targetPoint[0] - originPoint[0];
                                const dy = targetPoint[1] - originPoint[1];
                                const dr = Math.sqrt(dx * dx + dy * dy) * 1.5;
                                
                                const pathD = `M ${originPoint[0]},${originPoint[1]} A ${dr},${dr} 0 0,1 ${targetPoint[0]},${targetPoint[1]}`;
                                const pathColor = MEMORY_COLORS[stats.primaryType] || '#f5c26b';

                                return (
                                    <g key={hometown} className="group cursor-pointer" 
                                       onClick={() => setSelectedRegion(hometown)}
                                       onMouseEnter={() => setHoveredRegion(hometown)}
                                       onMouseLeave={() => setHoveredRegion(null)}
                                       style={{ pointerEvents: isDimmed ? 'none' : 'auto' }}
                                    >
                                        {/* Main Path: Draws solid for first 3s, then becomes dashed with breathing effect */}
                                        <motion.path
                                            initial={{ pathLength: 0, opacity: 0 }}
                                            animate={{ 
                                                pathLength: 1, 
                                                opacity: isDimmed ? 0.05 : isActive ? 1 : [0.3, 0.6, 0.3],
                                                strokeWidth: isActive ? (1.5 / transform.k) : (0.5 / transform.k)
                                            }}
                                            transition={{ 
                                                pathLength: { duration: 3, ease: "easeInOut" },
                                                opacity: isActive ? { duration: 0.5 } : { duration: 4, repeat: Infinity, ease: "easeInOut" },
                                                strokeWidth: { duration: 0.5 }
                                            }}
                                            d={pathD}
                                            fill="none"
                                            stroke={pathColor}
                                            className={isActive ? "glow-gold-bright" : ""}
                                            style={{ 
                                                strokeDasharray: isActive ? 'none' : '2,6',
                                                strokeDashoffset: 0,
                                                filter: `opacity(0.8) drop-shadow(0 0 ${isActive ? 8 : 4}px ${pathColor})`
                                            }}
                                        />
                                        
                                        {/* Flowing Dash animation (when idle/active) */}
                                        {!isDimmed && (
                                            <motion.path
                                                d={pathD}
                                                fill="none"
                                                stroke={pathColor}
                                                strokeWidth={(0.8 / transform.k)}
                                                strokeDasharray="10,80"
                                                animate={{
                                                    opacity: isActive ? 1 : [0.1, 0.3, 0.1],
                                                }}
                                                transition={{
                                                    opacity: { duration: 3, repeat: Infinity, ease: "easeInOut" }
                                                }}
                                                className="pointer-events-none"
                                                style={{ filter: `drop-shadow(0 0 5px ${pathColor})` }}
                                            >
                                                <animate attributeName="stroke-dashoffset" from="240" to="0" dur="5s" repeatCount="indefinite" />
                                            </motion.path>
                                        )}

                                        {/* Origin Node + Label */}
                                        <g transform={`translate(${originPoint[0]}, ${originPoint[1]})`}>
                                            <motion.circle
                                                r={(3 + Math.sqrt(stats.count) * 1.2) / transform.k}
                                                fill={pathColor}
                                                className="glow-gold"
                                                animate={{ 
                                                    scale: isActive ? 1.4 : 1,
                                                    opacity: isDimmed ? 0.1 : 1
                                                }}
                                            />
                                            {/* Text Label (Show only when showUI is true) */}
                                            {showUI && (
                                                <text
                                                    y={-(12 + Math.sqrt(stats.count) * 2) / transform.k}
                                                    textAnchor="middle"
                                                    className={`fill-readable text-[10px] uppercase font-bold tracking-[0.2em] transition-opacity duration-500 pointer-events-none drop-shadow-md ${isDimmed ? 'opacity-0' : isActive ? 'opacity-100 scale-110' : 'opacity-60'}`}
                                                    style={{ fontSize: (isActive ? 12 : 9) / transform.k }}
                                                >
                                                    {hometown}
                                                </text>
                                            )}
                                        </g>

                                        {/* Interaction Tooltip on Path Hover */}
                                        {hoveredRegion === hometown && (
                                            <foreignObject 
                                                x={(originPoint[0] + targetPoint[0]) / 2 - 60 / transform.k} 
                                                y={(originPoint[1] + targetPoint[1]) / 2 - dr/4 - 40 / transform.k} 
                                                width={120 / transform.k} 
                                                height={60 / transform.k}
                                                className="pointer-events-none"
                                            >
                                                <div className="glass-card rounded-lg p-2 text-center border-gold/30">
                                                    <p className="text-readable text-[8px] font-bold uppercase tracking-widest">{hometown}</p>
                                                    <p className="text-gold text-[7px] font-mono">{stats.count} People</p>
                                                    <p className="text-gold/40 text-[6px] uppercase tracking-tighter">{stats.primaryType}</p>
                                                </div>
                                            </foreignObject>
                                        )}
                                    </g>
                                );
                            })}
                        </g>

                        {/* Hong Kong Hub (Unified Destination - High Contrast) */}
                        <g transform={`translate(${targetPoint[0]}, ${targetPoint[1]})`} className="pointer-events-none">
                            {[1, 2, 3, 4, 5].map((i) => (
                                <motion.circle
                                    key={`ripple-${i}`}
                                    r={0}
                                    animate={{ 
                                        r: [0, (40 + i * 25) / transform.k], 
                                        opacity: [0.8, 0] 
                                    }}
                                    transition={{ 
                                        duration: 6, 
                                        repeat: Infinity, 
                                        delay: i * 1,
                                        ease: "easeOut"
                                    }}
                                    fill="none"
                                    stroke="rgba(245, 194, 107, 0.6)"
                                    strokeWidth={0.8 / transform.k}
                                />
                            ))}
                            <motion.circle 
                                r={7 / transform.k}
                                fill="#ffffff"
                                style={{ filter: 'drop-shadow(0 0 15px #f5c26b)' }}
                                animate={{ scale: [1, 1.2, 1] }}
                                transition={{ duration: 2, repeat: Infinity }}
                            />
                            <circle 
                                r={18 / transform.k}
                                fill="url(#hkGlowGradient)"
                                opacity="0.6"
                            />
                        </g>

                        {/* Continent Labels (Show only when showUI is true) */}
                        {showUI && (
                             <g className="continent-labels pointer-events-none">
                             {continents.map((continent) => {
                                 const pt = projection(continent.coords) || [0,0];
                                 return (
                                     <text
                                         key={continent.name}
                                         x={pt[0]}
                                         y={pt[1]}
                                         textAnchor="middle"
                                         className="fill-gold text-[10px] uppercase font-bold tracking-[0.4em] opacity-30 select-none"
                                         style={{ fontSize: 12 / transform.k }}
                                     >
                                         {continent.name}
                                     </text>
                                 );
                             })}
                         </g>
                        )}
                    </g>

                    <defs>
                        <radialGradient id="hkGlowGradient">
                            <stop offset="0%" stopColor="#f5c26b" />
                            <stop offset="100%" stopColor="transparent" />
                        </radialGradient>
                        <pattern id="starPatternLand" width="20" height="20" patternUnits="userSpaceOnUse">
                            <circle cx="2" cy="3" r="0.2" fill="rgba(245,194,107,0.4)" />
                            <circle cx="15" cy="12" r="0.15" fill="rgba(245,194,107,0.3)" />
                            <circle cx="8" cy="18" r="0.1" fill="rgba(245,194,107,0.2)" />
                        </pattern>
                        <radialGradient id="goldGradientEdges" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="transparent" />
                            <stop offset="80%" stopColor="rgba(245,194,107,0.05)" />
                            <stop offset="100%" stopColor="rgba(245,194,107,0.15)" />
                        </radialGradient>
                        <mask id="mapMask">
                            {viewMode === 'global' ? 
                                mapFeatures?.features.map((f: any, i: number) => (
                                    <path key={`mask-path-global-${i}`} d={pathGenerator(f) || undefined} fill="white" />
                                )) :
                                hkFeatures?.features.map((f: any, i: number) => (
                                    <path key={`mask-path-hk-${i}`} d={pathGenerator(f) || undefined} fill="white" />
                                ))
                            }
                        </mask>
                    </defs>
                </svg>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 4. Detail Overlay (Modal) */}
      <AnimatePresence>
        {selectedRegion && regionStats[selectedRegion] && (
            <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-[200] flex items-center justify-center p-6 bg-black/80 backdrop-blur-xl"
                onClick={() => setSelectedRegion(null)}
            >
                <motion.div 
                    initial={{ scale: 0.9, y: 20, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.9, y: 20, opacity: 0 }}
                    className="w-full max-w-xl glass-card rounded-2xl p-10 space-y-10 shadow-[0_40px_100px_rgba(0,0,0,0.8)] relative overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="absolute top-0 right-0 p-10 text-[60px] font-serif italic text-gold/[0.03] -z-10 select-none">
                        {selectedRegion}
                    </div>

                    <div className="flex items-start justify-between border-b border-gold/10 pb-8">
                        <div className="space-y-4">
                            <div className="flex items-center space-x-3 text-gold/60">
                                <MapPin className="w-4 h-4" />
                                <span className="text-[10px] uppercase tracking-[0.4em] font-bold">Origin Site</span>
                            </div>
                            <h3 className="text-4xl font-serif italic text-white/90 drop-shadow-sm">{selectedRegion}</h3>
                        </div>
                        <div className="bg-gold/5 border border-gold/10 rounded-2xl px-6 py-4 text-center">
                            <p className="text-[8px] uppercase tracking-widest text-gold/40 mb-1">Participants</p>
                            <p className="text-2xl font-light font-mono text-gold">{regionStats[selectedRegion].count}</p>
                        </div>
                    </div>

                    <div className="space-y-8">
                        <p className="text-[10px] uppercase tracking-[0.3em] text-gold/60 font-bold border-l-2 border-gold/40 pl-3">Memory Registry</p>
                        <div className="space-y-6 max-h-[450px] overflow-y-auto pr-4 custom-scrollbar">
                            {regionStats[selectedRegion].memories.map((m, i) => (
                                <motion.div 
                                    key={m.id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: i * 0.1 }}
                                    className="bg-gold/[0.03] border border-gold/10 rounded-2xl p-8 space-y-4 hover:border-gold/30 hover:bg-gold/[0.05] transition-all group shadow-lg"
                                >
                                    <p className="text-lg font-serif italic text-readable leading-relaxed group-hover:text-white transition-colors">
                                        “我从 {selectedRegion} 来，带着我的 {m.object}。”
                                    </p>
                                    <p className="text-xs font-light text-readable/60 leading-relaxed tracking-wide">
                                        “I arrived from {selectedRegion}, carrying my {m.object}.”
                                    </p>
                                    <div className="flex items-center justify-between pt-4 border-t border-gold/5">
                                        <div className="flex items-center space-x-2">
                                            <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: MEMORY_COLORS[m.memoryType] }} />
                                            <span className="text-[9px] uppercase tracking-[0.2em] text-gold font-bold">{m.memoryType}</span>
                                        </div>
                                        <span className="text-[8px] font-mono text-gold/30">{new Date(m.createdAt?.seconds * 1000).toLocaleDateString()}</span>
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    </div>

                    <button 
                        onClick={() => setSelectedRegion(null)}
                        className="w-full py-4 bg-gold/5 hover:bg-gold/10 border border-gold/10 hover:border-gold/40 rounded-xl text-[10px] uppercase tracking-[0.5em] text-gold/60 hover:text-gold transition-all"
                    >
                        Close Registry
                    </button>
                </motion.div>
            </motion.div>
        )}
      </AnimatePresence>

      {/* 5. Utility Controls (Bottom Right) */}
      <div className="absolute bottom-10 right-12 z-[160] flex items-center space-x-4">
          <button 
            onClick={clearAllData}
            disabled={isClearing}
            className={`flex items-center space-x-2 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-full text-red-500/80 transition-all shadow-[0_0_15px_rgba(239,68,68,0.1)] group ${isClearing ? 'opacity-50 cursor-not-allowed' : 'hover:bg-red-500/20 hover:border-red-500/60 hover:text-red-500'}`}
            title="Clear Archive"
          >
            <Trash2 className={`w-4 h-4 ${isClearing ? 'animate-spin' : ''}`} />
            <span className="text-[10px] uppercase tracking-[0.2em] font-bold">
              {isClearing ? 'Clearing...' : 'Clear Data'}
            </span>
          </button>
          
          <button 
            onClick={() => setShowUI(!showUI)}
            className="p-4 bg-black/40 backdrop-blur-xl border border-gold/20 rounded-full text-gold hover:text-readable hover:border-gold/60 transition-all shadow-[0_0_20px_rgba(245,194,107,0.1)] active:scale-95"
            title={showUI ? "Hide Interface" : "Show Interface"}
          >
            {showUI ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
      </div>

      {/* Atmosphere Layers */}
      <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0 bg-noise opacity-[0.03] mix-blend-overlay" />
          <div className="absolute inset-0 bg-gradient-to-tr from-black via-transparent to-black opacity-60" />
      </div>
    </div>
  );
}
