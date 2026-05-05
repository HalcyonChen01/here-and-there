/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Zap, Users, Building2, UtensilsCrossed, AudioLines, 
  ArrowDownToDot, CircleOff, Infinity as InfinityIcon, Waves, MapPin,
  Home, Sparkles, ChevronRight
} from 'lucide-react';
import { GoogleGenAI } from "@google/genai";
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import MigrationVisualizer from './components/MigrationVisualizer';

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

type QuestionStep = 'input' | 'submitting' | 'visualize';

export default function App() {
  const [step, setStep] = useState<QuestionStep>('input');
  const [formData, setFormData] = useState({
    hometown: '',
    object: '',
    memoryType: '',
    urbanExperience: '',
    feeling: '',
  });
  const [coords, setCoords] = useState<[number, number] | null>(null);

  const urbanOptions = [
    { label: 'Neon lights / 霓虹燈', value: 'Neon lights', icon: <Zap className="w-4 h-4" /> },
    { label: 'Crowds / 人流', value: 'Crowds', icon: <Users className="w-4 h-4" /> },
    { label: 'High-rise view / 窗外高樓', value: 'High-rise view', icon: <Building2 className="w-4 h-4" /> },
    { label: 'Food / 食物', value: 'Food', icon: <UtensilsCrossed className="w-4 h-4" /> },
    { label: 'Sounds & smells / 聲音與氣味', value: 'Sounds & smells', icon: <AudioLines className="w-4 h-4" /> }
  ];

  const memoryTypeOptions = [
    { label: 'Food / Taste / 食物与味道', value: 'Food / Taste', icon: <UtensilsCrossed className="w-4 h-4" /> },
    { label: 'Nature / Weather / 自然与天气', value: 'Nature / Weather', icon: <Waves className="w-4 h-4" /> },
    { label: 'Street / Architecture / 街道与建筑', value: 'Street / Architecture', icon: <Building2 className="w-4 h-4" /> },
    { label: 'Family / Interior / 家人与室内', value: 'Family / Interior', icon: <Home className="w-4 h-4" /> },
    { label: 'Sound / Smell / 声音与气味', value: 'Sound / Smell', icon: <AudioLines className="w-4 h-4" /> }
  ];

  const feelingOptions = [
    { label: 'Compression / 擠壓', value: 'Compression', icon: <ArrowDownToDot className="w-4 h-4" /> },
    { label: 'Detachment / 疏離', value: 'Detachment', icon: <CircleOff className="w-4 h-4" /> },
    { label: 'Adaptation / 適應', value: 'Adaptation', icon: <InfinityIcon className="w-4 h-4" /> },
    { label: 'Flux / 流動', value: 'Flux', icon: <Waves className="w-4 h-4" /> },
    { label: 'Fleeting belonging / 片刻歸屬', value: 'Fleeting belonging', icon: <MapPin className="w-4 h-4" /> }
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStep('submitting');
    
    let resolvedCoords: [number, number] = [116.4074, 39.9042]; // Default Beijing

    try {
      const geoResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Act as a geocoding service. Return ONLY the JSON coordinates for "${formData.hometown}". Format: {"lon": number, "lat": number}. No other text. Example: {"lon": 116.4, "lat": 39.9}`,
      });

      try {
        const geoText = geoResponse.text?.replace(/```json|```/g, '').trim();
        const geoData = JSON.parse(geoText || '{}');
        if (typeof geoData.lon === 'number' && typeof geoData.lat === 'number') {
          resolvedCoords = [geoData.lon, geoData.lat];
        }
      } catch (e) {
        console.error("Geocoding parse failed", e);
      }

      // Save to Firestore
      try {
        await addDoc(collection(db, 'memories'), {
          ...formData,
          coordinates: {
            lng: resolvedCoords[0],
            lat: resolvedCoords[1]
          },
          createdAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'memories');
      }

      setCoords(resolvedCoords);
      setStep('visualize');
    } catch (error) {
      console.error("Submission failed", error);
      // Even if geocoding/firebase fails, we show something
      setCoords(resolvedCoords);
      setStep('visualize');
    }
  };

  if (step === 'visualize' && coords) {
    return (
      <MigrationVisualizer 
        data={formData} 
        originCoords={coords}
        onBack={() => {
          setStep('input');
          setCoords(null);
          setFormData({
            hometown: '',
            object: '',
            memoryType: '',
            urbanExperience: '',
            feeling: '',
          });
        }} 
      />
    );
  }

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0a0a0a] text-white font-sans selection:bg-gold/30">
      
      {/* Background Layer */}
      <div className="fixed inset-0 z-0 bg-[#020202]">
        <motion.div 
          animate={{ scale: [1, 1.05, 1] }}
          transition={{ duration: 30, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 z-0 opacity-85"
          style={{
            backgroundImage: 'url("/assets/WEB BACK.png")',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
            filter: 'contrast(115%) brightness(85%)',
          }}
        />
        <div className="absolute inset-0 bg-grid-gold opacity-10" />
        <div className="absolute inset-0 bg-noise opacity-[0.03] mix-blend-overlay" />
      </div>
      <div className="fixed inset-0 z-1 bg-gradient-to-b from-transparent via-[#020202]/20 to-[#020202]/70" />

      {/* Top Navigation */}
      <nav className="absolute top-0 left-0 right-0 z-50 flex items-center justify-center py-10 pointer-events-none">
        <h2 className="font-serif text-2xl tracking-[0.4em] font-light italic text-gold-bright drop-shadow-[0_0_15px_rgba(245,194,107,0.3)] select-none pointer-events-auto">
          Here & There
        </h2>
      </nav>

      <main className="relative z-10 flex min-h-screen w-full pt-32 pb-20 lg:pt-40 lg:pb-32">
        
        {/* Left Side: Narrative */}
        <section className="hidden lg:flex w-[45%] flex-col justify-start pt-20 pl-20 pr-4 xl:pl-48 xl:pr-12">
            <motion.div
                initial={{ opacity: 0, x: -30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 1, ease: 'easeOut' }}
                className="space-y-10"
            >
                <div className="flex items-center space-x-4 text-[10px] uppercase tracking-[0.4em] text-gold/60 font-medium">
                    <div className="h-[1px] w-8 bg-gold" />
                    <span>A Questionnaire on Migration & Memory</span>
                </div>

                <h1 className="font-serif italic text-4xl xl:text-5xl text-white font-light leading-[1.2] drop-shadow-2xl">
                    What memory <br/> 
                    brought you here, <br/>
                    and where do you <br/>
                    find yourself now?
                </h1>

                <div className="space-y-6 max-w-sm">
                    <p className="text-[13px] font-light text-white/70 leading-relaxed tracking-wide">
                        Share fragments of memory, images, and emotion from your journey. 
                        Your story becomes part of a living archive—shaped by movement, reshaped through identity, and held in a shared space of belonging.
                    </p>
                    <p className="text-[13px] font-light text-white/60 leading-relaxed tracking-wide">
                        分享你的片刻、畫面與感受，<br/>
                        你的故事將成為香港集體記憶的一部分 —— 在流動中塑形，在身份中重構。
                    </p>
                </div>
            </motion.div>
        </section>

        {/* Form Container */}
        <div className="flex-1 flex items-start justify-center px-6 lg:px-12 xl:px-24">
            
            {/* Right Side: Form */}
            <section className="w-full max-w-2xl lg:max-w-3xl">
                <AnimatePresence mode="wait">
                    {step === 'input' && (
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -20 }}
                            transition={{ duration: 0.8 }}
                            className="w-full max-w-2xl bg-white/[0.015] border border-white/5 backdrop-blur-3xl rounded-[1.5rem] p-8 xl:p-10 shadow-[0_30px_60px_rgba(0,0,0,0.4)]"
                        >
                            <form
                                onSubmit={handleSubmit}
                                className="relative space-y-10 xl:space-y-12"
                            >
                                {/* Vertical Line Connection */}
                                <div className="absolute left-[13px] top-[14px] bottom-[100px] w-[1px] bg-white/10 z-0" />

                                {/* Step 01 */}
                                <div className="grid grid-cols-[30px_1fr] gap-x-8 items-start relative z-10">
                                    <div className="flex flex-col items-center">
                                        <motion.div 
                                            animate={{ 
                                                borderColor: formData.hometown ? '#f5c26b' : 'rgba(255,255,255,0.1)',
                                                color: formData.hometown ? '#f5c26b' : 'rgba(255,255,255,0.3)',
                                                boxShadow: formData.hometown ? '0 0 15px rgba(245,194,107,0.4)' : '0 0 0px rgba(0,0,0,0)',
                                                backgroundColor: '#0a0a0a',
                                                scale: formData.hometown ? 1.1 : 1
                                            }}
                                            className="w-7 h-7 rounded-full border bg-black flex items-center justify-center text-[9px] font-medium transition-all"
                                        >
                                            01
                                        </motion.div>
                                    </div>
                                    <div className="space-y-3 pt-1">
                                        <label className="text-[10px] uppercase tracking-[0.2em] text-white/80 font-medium">
                                            WHERE DO YOU COME FROM TO ARRIVE HERE? <br/>
                                            <span className="text-[11px] opacity-90 font-normal mt-1 block">你從哪裡來到這裡？</span>
                                        </label>
                                        <div className="group relative">
                                            <input
                                                type="text"
                                                required
                                                placeholder="e.g. Guizhou"
                                                value={formData.hometown}
                                                onChange={(e) => setFormData({ ...formData, hometown: e.target.value })}
                                                className="w-full bg-white/[0.04] border border-white/20 rounded-lg px-5 py-3 text-sm text-white font-light focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/20 transition-all placeholder:text-white/20"
                                            />
                                            <Sparkles className="absolute right-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20 group-focus-within:text-gold/40 transition-colors" />
                                        </div>
                                    </div>
                                </div>

                                {/* Step 02 */}
                                <div className="grid grid-cols-[30px_1fr] gap-x-8 items-start relative z-10">
                                    <div className="flex flex-col items-center">
                                        <motion.div 
                                            animate={{ 
                                                borderColor: formData.object ? '#f5c26b' : 'rgba(255,255,255,0.1)',
                                                color: formData.object ? '#f5c26b' : 'rgba(255,255,255,0.3)',
                                                boxShadow: formData.object ? '0 0 15px rgba(245,194,107,0.4)' : '0 0 0px rgba(0,0,0,0)',
                                                backgroundColor: '#0a0a0a',
                                                scale: formData.object ? 1.1 : 1
                                            }}
                                            className="w-7 h-7 rounded-full border bg-black flex items-center justify-center text-[9px] font-medium transition-all"
                                        >
                                            02
                                        </motion.div>
                                    </div>
                                    <div className="space-y-3 pt-1">
                                        <label className="text-[10px] uppercase tracking-[0.2em] text-white/80 font-medium leading-relaxed">
                                            CLOSE YOUR EYES. WHAT IS THE FIRST IMAGE OF YOUR HOMETOWN THAT COMES TO MIND? <br/>
                                            <span className="text-[11px] opacity-90 font-normal mt-1 block">閉上眼，你最先想到的家鄉畫面是什麼？請用一個具體的事物來描述：</span>
                                        </label>
                                        <div className="group relative">
                                            <input
                                                type="text"
                                                required
                                                placeholder="Describe it with one object"
                                                value={formData.object}
                                                onChange={(e) => setFormData({ ...formData, object: e.target.value })}
                                                className="w-full bg-white/[0.04] border border-white/20 rounded-lg px-5 py-3 text-sm text-white font-light focus:outline-none focus:border-gold/60 focus:ring-1 focus:ring-gold/20 transition-all placeholder:text-white/20"
                                            />
                                            <Sparkles className="absolute right-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20 group-focus-within:text-gold/40 transition-colors" />
                                        </div>
                                    </div>
                                </div>

                                {/* Step 03 (New) */}
                                <div className="grid grid-cols-[30px_1fr] gap-x-8 items-start relative z-10">
                                    <div className="flex flex-col items-center">
                                        <motion.div 
                                            animate={{ 
                                                borderColor: formData.memoryType ? '#f5c26b' : 'rgba(255,255,255,0.1)',
                                                color: formData.memoryType ? '#f5c26b' : 'rgba(255,255,255,0.3)',
                                                boxShadow: formData.memoryType ? '0 0 15px rgba(245,194,107,0.4)' : '0 0 0px rgba(0,0,0,0)',
                                                backgroundColor: '#0a0a0a',
                                                scale: formData.memoryType ? 1.1 : 1
                                            }}
                                            className="w-7 h-7 rounded-full border bg-black flex items-center justify-center text-[9px] font-medium transition-all"
                                        >
                                            03
                                        </motion.div>
                                    </div>
                                    <div className="space-y-4 pt-1">
                                        <label className="text-[10px] uppercase tracking-[0.2em] text-white/80 font-medium">
                                            WHICH TYPE OF MEMORY DOES THIS SCENE MOST CLOSELY RELATE TO? <br/>
                                            <span className="text-[11px] opacity-90 font-normal mt-1 block">这个画面最接近哪一种记忆？</span>
                                        </label>
                                        <div className="flex flex-wrap gap-2">
                                            {memoryTypeOptions.map((opt) => (
                                                <label key={opt.value} className="cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="memoryType"
                                                        required
                                                        checked={formData.memoryType === opt.value}
                                                        onChange={() => setFormData({ ...formData, memoryType: opt.value })}
                                                        className="sr-only peer"
                                                    />
                                                    <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.02] text-[10px] font-light text-white/60 transition-all hover:bg-white/[0.05] hover:border-white/20 peer-checked:bg-gold/15 peer-checked:border-gold/50 peer-checked:text-gold peer-checked:font-medium">
                                                        {opt.icon}
                                                        <span>{opt.label}</span>
                                                    </div>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Step 04 */}
                                <div className="grid grid-cols-[30px_1fr] gap-x-8 items-start relative z-10">
                                    <div className="flex flex-col items-center">
                                        <motion.div 
                                            animate={{ 
                                                borderColor: formData.urbanExperience ? '#f5c26b' : 'rgba(255,255,255,0.1)',
                                                color: formData.urbanExperience ? '#f5c26b' : 'rgba(255,255,255,0.3)',
                                                boxShadow: formData.urbanExperience ? '0 0 15px rgba(245,194,107,0.4)' : '0 0 0px rgba(0,0,0,0)',
                                                backgroundColor: '#0a0a0a',
                                                scale: formData.urbanExperience ? 1.1 : 1
                                            }}
                                            className="w-7 h-7 rounded-full border bg-black flex items-center justify-center text-[9px] font-medium transition-all"
                                        >
                                            04
                                        </motion.div>
                                    </div>
                                    <div className="space-y-4 pt-1">
                                        <label className="text-[10px] uppercase tracking-[0.2em] text-white/80 font-medium">
                                            IN HONG KONG, WHICH MOMENT MAKES YOU AWARE THAT “I AM HERE”? <br/>
                                            <span className="text-[11px] opacity-90 font-normal mt-1 block">在香港，哪一個日常瞬間最讓你意識到「我在這裡」？</span>
                                        </label>
                                        <div className="flex flex-wrap gap-2">
                                            {urbanOptions.map((opt) => (
                                                <label key={opt.value} className="cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="urban"
                                                        required
                                                        checked={formData.urbanExperience === opt.value}
                                                        onChange={() => setFormData({ ...formData, urbanExperience: opt.value })}
                                                        className="sr-only peer"
                                                    />
                                                    <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.02] text-[10px] font-light text-white/60 transition-all hover:bg-white/[0.05] hover:border-white/20 peer-checked:bg-gold/15 peer-checked:border-gold/50 peer-checked:text-gold peer-checked:font-medium">
                                                        {opt.icon}
                                                        <span>{opt.label}</span>
                                                    </div>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Step 05 */}
                                <div className="grid grid-cols-[30px_1fr] gap-x-8 items-start relative z-10">
                                    <div className="flex flex-col items-center">
                                        <motion.div 
                                            animate={{ 
                                                borderColor: formData.feeling ? '#f5c26b' : 'rgba(255,255,255,0.1)',
                                                color: formData.feeling ? '#f5c26b' : 'rgba(255,255,255,0.3)',
                                                boxShadow: formData.feeling ? '0 0 15px rgba(245,194,107,0.4)' : '0 0 0px rgba(0,0,0,0)',
                                                backgroundColor: '#0a0a0a',
                                                scale: formData.feeling ? 1.1 : 1
                                            }}
                                            className="w-7 h-7 rounded-full border bg-black flex items-center justify-center text-[9px] font-medium transition-all"
                                        >
                                            05
                                        </motion.div>
                                    </div>
                                    <div className="space-y-4 pt-1">
                                        <label className="text-[10px] uppercase tracking-[0.2em] text-white/80 font-medium">
                                            WHICH SPATIAL FEELING BEST DESCRIBES YOUR STATE IN HK? <br/>
                                            <span className="text-[11px] opacity-90 font-normal mt-1 block">此刻在香港，你的狀態更接近哪一種空間感受？</span>
                                        </label>
                                        <div className="flex flex-wrap gap-2">
                                            {feelingOptions.map((opt) => (
                                                <label key={opt.value} className="cursor-pointer">
                                                    <input
                                                        type="radio"
                                                        name="feeling"
                                                        required
                                                        checked={formData.feeling === opt.value}
                                                        onChange={() => setFormData({ ...formData, feeling: opt.value })}
                                                        className="sr-only peer"
                                                    />
                                                    <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.02] text-[10px] font-light text-white/60 transition-all hover:bg-white/[0.05] hover:border-white/20 peer-checked:bg-gold/15 peer-checked:border-gold/50 peer-checked:text-gold peer-checked:font-medium">
                                                        {opt.icon}
                                                        <span>{opt.label}</span>
                                                    </div>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-6 ml-[62px]">
                                    <button
                                        type="submit"
                                        className="group relative w-72 overflow-hidden rounded-lg border border-gold/30 bg-gold/5 py-3 transition-all hover:bg-gold/10"
                                    >
                                        <div className="absolute inset-0 bg-gold/5 opacity-0 group-hover:opacity-100 transition-opacity blur-lg" />
                                        <div className="relative flex items-center justify-center space-x-4 text-gold tracking-[0.6em] text-[10px] font-medium uppercase">
                                            <span>INSCRIBE</span>
                                            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                                        </div>
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    )}

                    {step === 'submitting' && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="flex flex-col items-center justify-center h-full space-y-8"
                        >
                            <div className="relative w-16 h-16">
                                <motion.div 
                                    animate={{ rotate: 360 }}
                                    transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
                                    className="absolute inset-0 border-t-2 border-r-2 border-gold rounded-full shadow-[0_0_20px_rgba(245,194,107,0.2)]" 
                                />
                                <motion.div 
                                    animate={{ opacity: [0.3, 1, 0.3] }}
                                    transition={{ duration: 2, repeat: Infinity }}
                                    className="absolute inset-0 flex items-center justify-center"
                                >
                                    <Home className="w-5 h-5 text-gold/40" />
                                </motion.div>
                            </div>
                            <div className="text-center space-y-2">
                                <p className="text-[10px] uppercase tracking-[0.8em] text-gold/60 font-medium">Record The Journey</p>
                                <p className="text-[9px] text-white/20 tracking-[0.3em]">Mapping archival nodes across temporal space</p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
      </section>
    </div>
  </main>
</div>
);
}
